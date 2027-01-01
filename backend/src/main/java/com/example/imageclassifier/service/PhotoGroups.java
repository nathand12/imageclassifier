package com.example.imageclassifier.service;

import com.example.imageclassifier.controller.ApiException;
import com.example.imageclassifier.dto.GroupUndo;
import com.example.imageclassifier.dto.PageResponse;
import com.example.imageclassifier.dto.PhotoDto;
import com.example.imageclassifier.dto.PhotoGroupDto;
import com.example.imageclassifier.dto.PhotoSummaryDto;
import com.example.imageclassifier.dto.ReviewRequest;
import com.example.imageclassifier.model.Photo;
import com.example.imageclassifier.repository.PhotoRepository;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * What the user does with the groups of photos; the app's own groups are made in
 * BurstGroups. SightingQuery counts a group once. The app never changes a group the user touched.
 */
@Service
public class PhotoGroups {

    private static final int AROUND = 8; // photos to offer from before a group, and as many from after it
    // A photo without a camera date is sorted by the day it was uploaded.
    private static final String TAKEN = "coalesce(p.taken_at, p.uploaded_at at time zone 'UTC')";

    private final JdbcClient jdbc;
    private final ReviewService reviews;
    private final BurstGroups bursts;
    private final PhotoRepository photoRows;
    private final PhotoMapper mapper;

    public PhotoGroups(JdbcClient jdbc, ReviewService reviews, BurstGroups bursts, PhotoRepository photoRows, PhotoMapper mapper) {
        this.jdbc = jdbc;
        this.reviews = reviews;
        this.bursts = bursts;
        this.photoRows = photoRows;
        this.mapper = mapper;
    }

    // ---- changes: each answers how to undo it --------------------------------------------------

    /**
     * Puts the photos in one group. With a species, the bird on each photo gets that name; a photo
     * with several birds keeps its names.
     *
     * @param exact only these photos; otherwise the groups they were in come along
     */
    @Transactional
    public GroupUndo group(long userId, List<Long> photoIds, String speciesId, boolean exact) {
        bursts.lock(userId);
        Set<Long> ids = requireOwned(userId, photoIds);
        Set<Long> all = withGroups(ids);
        Set<Long> members = exact ? ids : all;
        if (ids.size() < 2 && members.size() < 2) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Choose two or more photos.");
        }
        List<Long> birds = speciesId == null || speciesId.isBlank() ? List.of() : onlyBirds(members);
        GroupUndo before = stateOf(all, birds);
        jdbc.sql("update photo set grouped_by_hand = true where id in (:ids)").param("ids", all).update();
        jdbc.sql("update photo set group_id = :group where id in (:ids)")
                .param("group", bursts.newGroup()).param("ids", members).update();
        birds.forEach(bird -> reviews.answer(userId, bird, new ReviewRequest("correct", speciesId)));
        bursts.update(userId, all);
        return before;
    }

    /** Takes the photos out of their groups. */
    @Transactional
    public GroupUndo ungroup(long userId, List<Long> photoIds) {
        bursts.lock(userId);
        Set<Long> ids = requireOwned(userId, photoIds);
        Set<Long> all = withGroups(ids);
        GroupUndo before = stateOf(all, List.of());
        jdbc.sql("update photo set grouped_by_hand = true where id in (:ids)").param("ids", all).update();
        jdbc.sql("update photo set group_id = null where id in (:ids)").param("ids", ids).update();
        bursts.update(userId, all);
        return before;
    }

    /** The user wants to keep these photos apart, except those that are in a group already. */
    @Transactional
    public GroupUndo refuse(long userId, List<Long> photoIds) {
        bursts.lock(userId);
        Set<Long> ids = requireOwned(userId, photoIds);
        jdbc.sql("""
                        insert into photo_not_same (photo_a, photo_b)
                        select a.id, b.id from photo a join photo b on a.id < b.id
                        where a.id in (:ids) and b.id in (:ids) and (a.group_id is null or a.group_id is distinct from b.group_id)
                        on conflict do nothing""")
                .param("ids", ids).update();
        bursts.update(userId, ids);
        return new GroupUndo(List.of(), List.of(), List.copyOf(ids));
    }

    @Transactional
    public void restore(long userId, GroupUndo before) {
        bursts.lock(userId);
        Set<Long> ids = new HashSet<>(before.refused());
        before.photos().forEach(photo -> ids.add(photo.id()));
        if (ids.isEmpty()) {
            return;
        }
        requireOwned(userId, ids);
        Set<Long> all = withGroups(ids);
        // The groups get new numbers: a number that comes from outside is never trusted.
        Map<Long, Long> numbers = new HashMap<>();
        for (GroupUndo.PhotoState photo : before.photos()) {
            Long group = photo.groupId() == null ? null : numbers.computeIfAbsent(photo.groupId(), old -> bursts.newGroup());
            jdbc.sql("update photo set group_id = :group, grouped_by_hand = :byHand where id = :id")
                    .param("group", group).param("byHand", photo.byHand()).param("id", photo.id()).update();
        }
        if (!before.refused().isEmpty()) {
            jdbc.sql("delete from photo_not_same where photo_a in (:ids) and photo_b in (:ids)")
                    .param("ids", before.refused()).update();
        }
        for (GroupUndo.BirdState bird : before.birds()) {
            reviews.answer(userId, bird.id(), bird.species() == null
                    ? new ReviewRequest("undo", null) : new ReviewRequest("correct", bird.species()));
        }
        bursts.update(userId, all);
    }

    private GroupUndo stateOf(Set<Long> photoIds, List<Long> birdIds) {
        return new GroupUndo(
                jdbc.sql("select id, group_id, grouped_by_hand from photo where id in (:ids) order by id").param("ids", photoIds)
                        .query((rs, n) -> new GroupUndo.PhotoState(rs.getLong("id"), rs.getObject("group_id", Long.class), rs.getBoolean("grouped_by_hand"))).list(),
                birdIds.isEmpty() ? List.of() : jdbc.sql("select id, confirmed_species from detection where id in (:ids) order by id").param("ids", birdIds)
                        .query((rs, n) -> new GroupUndo.BirdState(rs.getLong("id"), rs.getString("confirmed_species"))).list(),
                List.of());
    }

    /** The bird of each photo that has one bird. */
    private List<Long> onlyBirds(Set<Long> photoIds) {
        return jdbc.sql("""
                        select min(id) from detection where photo_id in (:ids) and review_status not in ('REJECTED', 'TOO_BLURRY', 'UNRELIABLE')
                        group by photo_id having count(*) = 1""")
                .param("ids", photoIds).query(Long.class).list();
    }

    private Set<Long> withGroups(Set<Long> photoIds) {
        return new HashSet<>(jdbc.sql("""
                        select id from photo where id in (:ids)
                           or group_id in (select group_id from photo where id in (:ids) and group_id is not null)""")
                .param("ids", photoIds).query(Long.class).list());
    }

    private Set<Long> requireOwned(long userId, Collection<Long> photoIds) {
        Set<Long> ids = Set.copyOf(photoIds);
        long owned = jdbc.sql("select count(*) from photo where user_id = :userId and id in (:ids)")
                .param("userId", userId).param("ids", ids).query(Long.class).single();
        if (owned != ids.size()) {
            throw ApiException.notFoundPhoto();
        }
        return ids;
    }

    // ---- lists -------------------------------------------------------------------------------

    /** What the app would like to know: newest first. */
    public PageResponse<PhotoGroupDto> suggestions(long userId, PageParams page) {
        return list(userId, "suggestion_id", "", page, null);
    }

    /**
     * The groups, first the ones where a bird got its name from another photo, then newest first.
     *
     * @param only the number of the one group to show, or null
     */
    public PageResponse<PhotoGroupDto> groups(long userId, PageParams page, Long only) {
        return list(userId, "group_id", """
                bool_or(exists (select 1 from detection d where d.photo_id = p.id and d.group_species is not null
                    and d.review_status = 'UNREVIEWED')) desc, """, page, only);
    }

    private PageResponse<PhotoGroupDto> list(long userId, String column, String first, PageParams page, Long only) {
        boolean suggestion = column.equals("suggestion_id");
        String where = " from photo p where p.user_id = :userId and p.%1$s is not null and (cast(:only as bigint) is null or p.%1$s = :only)"
                .formatted(column);
        List<Long> numbers = jdbc.sql("select p." + column + where + " group by p." + column + " order by " + first
                        + "max(" + TAKEN + ") desc, p." + column + " desc limit :limit offset :offset")
                .param("userId", userId).param("only", only).param("limit", page.limit()).param("offset", page.offset())
                .query(Long.class).list();
        long total = jdbc.sql("select count(distinct p." + column + ")" + where)
                .param("userId", userId).param("only", only).query(Long.class).single();
        if (numbers.isEmpty()) {
            return new PageResponse<>(List.of(), total, null);
        }
        record Member(long number, long photoId, boolean byHand) {}
        List<Member> members = jdbc.sql("select p.%1$s, p.id, p.grouped_by_hand from photo p where p.user_id = :userId and p.%1$s in (:numbers) order by %2$s, p.id"
                        .formatted(column, TAKEN))
                .param("userId", userId).param("numbers", numbers)
                .query((rs, n) -> new Member(rs.getLong(1), rs.getLong(2), rs.getBoolean(3))).list();
        Map<Long, PhotoSummaryDto> photos = summaries(members.stream().map(Member::photoId).toList()).stream()
                .collect(Collectors.toMap(PhotoSummaryDto::id, Function.identity()));
        Map<Long, List<Member>> byNumber = members.stream().collect(Collectors.groupingBy(Member::number));
        List<PhotoGroupDto> items = numbers.stream().map(number -> {
            List<Member> group = byNumber.get(number);
            return new PhotoGroupDto(number, suggestion, group.get(0).byHand(),
                    group.stream().map(member -> photos.get(member.photoId())).toList());
        }).toList();
        return new PageResponse<>(items, total, page.nextCursor(total));
    }

    /** Photos taken just before and just after a group, to add to it. In the order they were taken. */
    public List<PhotoSummaryDto> around(long userId, long group) {
        String near = """
                (select p.id, %1$s as taken from photo p, span
                 where p.user_id = :userId and p.group_id is distinct from :group and %1$s %2$s
                 order by %1$s %3$s, p.id %3$s limit :around)""";
        List<Long> ids = jdbc.sql("with span as (select min(" + TAKEN + ") as first, max(" + TAKEN + ") as last from photo p"
                        + " where p.user_id = :userId and p.group_id = :group), near as ("
                        + near.formatted(TAKEN, "< span.first", "desc") + " union all "
                        + near.formatted(TAKEN, ">= span.first", "asc") + ") select id from near order by taken, id")
                .param("userId", userId).param("group", group).param("around", AROUND).query(Long.class).list();
        return summaries(ids);
    }

    /** These photos of the user as they are now, for a page that saw them before a group named their birds. */
    public List<PhotoDto> current(long userId, List<Long> photoIds) {
        return mapper.toDtos(photoRows.findAllById(photoIds).stream().filter(photo -> photo.getUserId() == userId).toList());
    }

    private List<PhotoSummaryDto> summaries(List<Long> ids) {
        Map<Long, Photo> found = photoRows.findAllById(ids).stream().collect(Collectors.toMap(Photo::getId, Function.identity()));
        List<Photo> inOrder = new ArrayList<>();
        ids.forEach(id -> inOrder.add(found.get(id)));
        return mapper.toSummaries(inOrder);
    }
}
