package com.example.imageclassifier.repository;

import com.example.imageclassifier.dto.PhotoSpeciesDto;
import com.example.imageclassifier.dto.UploadBatchDto;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.LinkedList;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Finds a user's photos by species tag, text, state and order.
 *
 * Every bird that was not rejected is a tag: the species the user chose, else the model's best guess.
 * A bird still needs the user when the model was unsure, nobody looked at it yet, and no other photo
 * of its group gives it a name.
 */
@Repository
public class PhotoSearch {

    /**
     * show: all, review, spotted or nobird. species, q: "" when not used. grouped: photos of the same
     * bird (a group) are one row, the cover of those that match. from, to: only photos uploaded at or
     * after the one and before the other; null for any time.
     */
    public record Filter(String show, String species, String q, String sort, boolean grouped, Instant from, Instant to) {}

    private static final Instant FAR = Instant.parse("9999-01-01T00:00:00Z");
    private static final Duration PAUSE = Duration.ofMinutes(30); // a longer one starts another upload

    private static final Map<String, String> SHOW = Map.of(
            "all", "true",
            "review", "exists (select 1 from detection d where d.photo_id = p.id and " + ReviewLists.OPEN + ")",
            "spotted", "exists (select 1 from detection d where d.photo_id = p.id"
                    + " and d.review_status not in ('REJECTED', 'TOO_BLURRY', 'UNRELIABLE') and not " + ReviewLists.OPEN + ")",
            "nobird", "p.status = 'CLASSIFIED' and not exists (select 1 from detection d"
                    + " where d.photo_id = p.id and d.review_status not in ('REJECTED', 'TOO_BLURRY', 'UNRELIABLE'))");

    // A photo without a camera date is sorted by the day it was uploaded.
    private static final String TAKEN = "coalesce(p.taken_at, p.uploaded_at at time zone 'UTC')";
    private static final Map<String, String> SORT = Map.of(
            "uploaded", "p.uploaded_at desc, p.id desc",
            "newest", TAKEN + " desc, p.id desc",
            "oldest", TAKEN + ", p.id",
            "place", "p.place nulls last, " + TAKEN + " desc, p.id desc");

    // A photo without a group is alone.
    private static final String GROUP = "coalesce(p.group_id, -p.id)";
    // The cover of a group: a photo that waits for the user, else the one the model saw best.
    private static final String COVER = "exists (select 1 from detection d where d.photo_id = p.id and " + ReviewLists.OPEN + ") desc,"
            + " (select max(d.top_confidence) from detection d where d.photo_id = p.id and d.review_status not in ('REJECTED', 'TOO_BLURRY', 'UNRELIABLE'))"
            + " desc nulls last, p.id";

    private static final String TAG = "coalesce(d.confirmed_species, d.group_species, lower(d.top_label))";
    private static final String WHERE = """
            p.user_id = :userId and %%s
            and p.uploaded_at >= :from and p.uploaded_at < :to
            and (:species = '' or exists (select 1 from detection d
                where d.photo_id = p.id and d.review_status not in ('REJECTED', 'TOO_BLURRY', 'UNRELIABLE') and %1$s = :species))
            and (:q = '' or %2$s like :pattern or %3$s like :pattern
                or exists (select 1 from detection d join species s on s.id = %1$s
                    where d.photo_id = p.id and d.review_status not in ('REJECTED', 'TOO_BLURRY', 'UNRELIABLE')
                      and (%4$s like :pattern or %5$s like :pattern)))""".formatted(TAG,
            plain("p.original_name"), plain("coalesce(p.place, '')"), plain("s.common_name"), plain("s.scientific_name"));

    private final JdbcClient jdbc;
    private final SpeciesRepository species;

    public PhotoSearch(JdbcClient jdbc, SpeciesRepository species) {
        this.jdbc = jdbc;
        this.species = species;
    }

    public static boolean knowsShow(String show) { return SHOW.containsKey(show); }

    public static boolean knowsSort(String sort) { return SORT.containsKey(sort); }

    public long count(long userId, Filter filter) {
        return jdbc.sql("select count(distinct " + (filter.grouped() ? GROUP : "p.id") + ") from photo p where " + where(filter))
                .params(params(userId, filter)).query(Long.class).single();
    }

    /**
     * How many photos each "show" value has (a group is one), and how many groups and suggested
     * groups there are.
     */
    public Map<String, Long> counts(long userId) {
        String columns = SHOW.entrySet().stream()
                .map(show -> "count(distinct " + GROUP + ") filter (where " + show.getValue() + ") as " + show.getKey())
                .collect(Collectors.joining(", "));
        Map<String, Long> result = new HashMap<>();
        jdbc.sql("select " + columns + ", count(distinct p.group_id) as groups,"
                        + " count(distinct p.suggestion_id) as suggestions from photo p where p.user_id = :userId")
                .param("userId", userId).query().singleRow()
                .forEach((name, count) -> result.put(name, ((Number) count).longValue()));
        return result;
    }

    public List<Long> ids(long userId, Filter filter, int limit, long offset) {
        String matches = "select p.*, row_number() over (partition by " + (filter.grouped() ? GROUP : "p.id")
                + " order by " + COVER + ") as place_in_group from photo p where " + where(filter);
        return jdbc.sql("select p.id from (" + matches + ") p where p.place_in_group = 1"
                        + " order by " + SORT.get(filter.sort()) + " limit :limit offset :offset")
                .params(params(userId, filter)).param("limit", limit).param("offset", offset)
                .query(Long.class).list();
    }

    /** The species on the user's photos, for the filter list. Photos of a group count as one. */
    public List<PhotoSpeciesDto> speciesOf(long userId) {
        return jdbc.sql("""
                        select s.id, s.common_name, cast(s.colors as text) as colors, count(distinct %s) as photos
                        from photo p join detection d on d.photo_id = p.id join species s on s.id = %s
                        where p.user_id = :userId and d.review_status not in ('REJECTED', 'TOO_BLURRY', 'UNRELIABLE')
                        group by s.id order by s.common_name""".formatted(GROUP, TAG))
                .param("userId", userId)
                .query((rs, row) -> new PhotoSpeciesDto(rs.getString("id"), rs.getString("common_name"),
                        species.readColors(rs.getString("colors")), rs.getInt("photos")))
                .list();
    }

    /** When the photos were uploaded, newest first: one row for photos that came one after the other on one day. */
    public List<UploadBatchDto> uploads(long userId, ZoneId zone) {
        List<Instant> moments = jdbc.sql("select uploaded_at from photo where user_id = :userId order by uploaded_at desc")
                .param("userId", userId)
                .query((rs, row) -> rs.getObject(1, OffsetDateTime.class).toInstant().truncatedTo(ChronoUnit.SECONDS)).list();
        LinkedList<UploadBatchDto> batches = new LinkedList<>();
        for (Instant at : moments) {
            UploadBatchDto last = batches.peekLast();
            if (last != null && Duration.between(at, last.from()).compareTo(PAUSE) <= 0
                    && LocalDate.ofInstant(at, zone).equals(LocalDate.ofInstant(last.from(), zone))) {
                batches.removeLast();
                batches.add(new UploadBatchDto(at, last.to(), last.photos() + 1));
            } else {
                batches.add(new UploadBatchDto(at, at.plusSeconds(1), 1));
            }
        }
        return batches;
    }

    private static String where(Filter filter) {
        return WHERE.formatted(SHOW.get(filter.show()));
    }

    private static Map<String, Object> params(long userId, Filter filter) {
        // The same clean-up as plain() below, and "cardinals" finds a cardinal.
        String q = filter.q().toLowerCase().replaceAll("['’]", "").replaceAll("[^a-z0-9]+", " ").strip();
        String singular = q.length() > 3 && q.endsWith("s") ? q.substring(0, q.length() - 1) : q;
        Map<String, Object> params = new HashMap<>();
        params.put("userId", userId);
        params.put("species", filter.species());
        params.put("from", (filter.from() == null ? Instant.EPOCH : filter.from()).atOffset(ZoneOffset.UTC));
        params.put("to", (filter.to() == null ? FAR : filter.to()).atOffset(ZoneOffset.UTC));
        params.put("q", filter.q());
        params.put("pattern", "%" + singular + "%");
        return params;
    }

    // "Steller's Jay" -> "stellers jay", "Black-capped" -> "black capped"
    private static String plain(String column) {
        return "regexp_replace(translate(lower(" + column + "), '''’', ''), '[^a-z0-9]+', ' ', 'g')";
    }
}
