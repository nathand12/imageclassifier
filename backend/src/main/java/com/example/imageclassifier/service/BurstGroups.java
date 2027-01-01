package com.example.imageclassifier.service;

import com.example.imageclassifier.config.AppProperties;
import com.example.imageclassifier.model.Detection;
import com.example.imageclassifier.model.Photo;
import com.example.imageclassifier.model.ReviewStatus;
import com.example.imageclassifier.repository.DetectionRepository;
import com.example.imageclassifier.repository.PhotoRepository;
import com.example.imageclassifier.repository.SpeciesRepository;
import com.example.imageclassifier.service.BirdMatcher.Bird;
import com.example.imageclassifier.service.BirdMatcher.Refused;
import jakarta.persistence.EntityManager;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Puts the photos of a burst in one group, whatever birds are on them, and suggests photos of the same
 * bird from a little later. Within a group, birds are compared one by one: an unsure bird gets the name
 * of a sure one only when it looks the same.
 *
 * Everything here follows from the photos, the user's answers and the user's own groups. It is worked
 * out again after every change, so the order in which photos arrive does not matter.
 */
@Service
public class BurstGroups {

    private static final Logger log = LoggerFactory.getLogger(BurstGroups.class);

    private final JdbcClient jdbc;
    private final PhotoRepository photos;
    private final DetectionRepository detections;
    private final SpeciesRepository species;
    private final TagSightings tagSightings;
    private final EntityManager entities;
    private final TransactionTemplate transaction;
    private final AppProperties.Bursts limits;
    private final BirdMatcher matcher;

    public BurstGroups(JdbcClient jdbc, PhotoRepository photos, DetectionRepository detections, SpeciesRepository species,
                       TagSightings tagSightings, EntityManager entities, TransactionTemplate transaction,
                       AppProperties properties) {
        this.jdbc = jdbc;
        this.photos = photos;
        this.detections = detections;
        this.species = species;
        this.tagSightings = tagSightings;
        this.entities = entities;
        this.transaction = transaction;
        this.limits = properties.bursts();
        this.matcher = new BirdMatcher(limits);
    }

    /** burst: photos at most a few seconds apart. visit: at most a few minutes. Both 0 without a camera date. */
    private record Shot(long id, LocalDateTime takenAt, Long groupId, boolean byHand, Long suggestionId, boolean identified, int burst, int visit) {
        /** The app may group or suggest it. A photo without an answer stays in sight, with its Try again button. */
        boolean free() {
            return !byHand && identified && burst > 0;
        }
    }

    private record Tags(Long sameBirdId, String groupSpecies) {}

    /** One change of a user's groups at a time. Call it before the transaction changes any row. */
    public void lock(long userId) {
        jdbc.sql("select 1 from pg_advisory_xact_lock(11, cast(:userId as integer))").param("userId", userId).query().listOfRows();
    }

    /** After a photo was added or deleted. That has succeeded already, so a problem here is only logged. */
    public void updateQuietly(long userId, Collection<Long> photoIds) {
        try {
            transaction.executeWithoutResult(status -> update(userId, photoIds));
        } catch (RuntimeException e) {
            log.error("Grouping the photos around {} failed", photoIds, e);
        }
    }

    /** Works out all groups again. It changes nothing unless the rules did, in a newer version of the app. */
    public void updateAll() {
        jdbc.sql("select distinct user_id from photo").query(Long.class).list().forEach(userId -> updateQuietly(userId,
                jdbc.sql("select id from photo where user_id = :userId").param("userId", userId).query(Long.class).list()));
    }

    /** Works out the groups of these photos and of the ones taken around them. */
    @Transactional
    public void update(long userId, Collection<Long> photoIds) {
        entities.flush(); // the queries below must see what this transaction changed
        lock(userId);
        List<Shot> shots = shotsAround(userId, Set.copyOf(photoIds));
        if (shots.isEmpty()) {
            return;
        }
        Set<Long> ids = shots.stream().map(Shot::id).collect(Collectors.toSet());
        Map<Long, Tags> before = new HashMap<>();
        Map<Long, List<Bird>> birds = birdsOn(ids, before);
        Set<Refused> refused = refusedAmong(ids);

        Map<Long, Long> groupOf = new HashMap<>(); // photo id -> group id
        Map<Long, Tags> after = new HashMap<>();
        groupsByHand(shots, birds, groupOf, after);
        groupsOfBursts(shots, birds, refused, groupOf, after);
        keepNames(birds.values().stream().flatMap(List::stream).toList(), groupOf, before, after);
        Map<Long, Long> suggestionOf = suggestions(shots, birds, refused, groupOf);

        for (Shot shot : shots) {
            Long group = groupOf.get(shot.id());
            Long suggestion = suggestionOf.get(shot.id());
            if (!Objects.equals(group, shot.groupId()) || !Objects.equals(suggestion, shot.suggestionId())) {
                jdbc.sql("update photo set group_id = :group, suggestion_id = :suggestion where id = :id")
                        .param("group", group).param("suggestion", suggestion).param("id", shot.id()).update();
            }
        }
        before.forEach((bird, old) -> save(bird, old, after.getOrDefault(bird, new Tags(null, null))));
    }

    /**
     * An answer about one bird must not bring back others. So a bird keeps the name it got from its group,
     * as long as one of the birds it was matched with still has that name.
     */
    private static void keepNames(List<Bird> birds, Map<Long, Long> groupOf, Map<Long, Tags> before, Map<Long, Tags> after) {
        record Source(Long group, Long sameBirdId, String name) {}
        Map<Source, Bird> sources = birds.stream().filter(bird -> bird.name() != null && before.get(bird.id()).sameBirdId() != null)
                .collect(Collectors.toMap(bird -> new Source(groupOf.get(bird.photoId()), before.get(bird.id()).sameBirdId(), bird.name()),
                        Function.identity(), (one, other) -> one));
        for (Bird bird : birds) {
            Tags old = before.get(bird.id());
            boolean lost = old.groupSpecies() != null && after.getOrDefault(bird.id(), new Tags(null, null)).groupSpecies() == null;
            Long group = groupOf.get(bird.photoId());
            if (!lost || !bird.open() || group == null || old.groupSpecies().equals(bird.not())) {
                continue;
            }
            Bird source = sources.get(new Source(group, old.sameBirdId(), old.groupSpecies()));
            if (source != null) {
                // Both stay under one number, so the next change finds the source again.
                Long number = after.computeIfAbsent(source.id(), id -> new Tags(old.sameBirdId(), null)).sameBirdId();
                after.put(bird.id(), new Tags(number, old.groupSpecies()));
            }
        }
    }

    private void save(long birdId, Tags old, Tags tags) {
        if (tags.equals(old)) {
            return;
        }
        jdbc.sql("update detection set same_bird_id = :same, group_species = :species where id = :id")
                .param("same", tags.sameBirdId()).param("species", tags.groupSpecies()).param("id", birdId).update();
        Detection bird = detections.findById(birdId).orElseThrow();
        entities.refresh(bird);
        if (!Objects.equals(old.groupSpecies(), tags.groupSpecies())) {
            Photo photo = photos.findById(bird.getPhotoId()).orElseThrow();
            tagSightings.update(photo, bird);
        }
    }

    // ---- groups ------------------------------------------------------------------------------

    private void groupsByHand(List<Shot> shots, Map<Long, List<Bird>> birds, Map<Long, Long> groupOf, Map<Long, Tags> tags) {
        Map<Long, List<Shot>> groups = shots.stream().filter(shot -> shot.byHand() && shot.groupId() != null)
                .collect(Collectors.groupingBy(Shot::groupId));
        groups.forEach((group, members) -> {
            if (members.size() < 2) {
                return; // a photo on its own is no group
            }
            members.forEach(shot -> groupOf.put(shot.id(), group));
            List<Bird> all = birdsOf(members, birds);
            tag(BirdMatcher.sets(all, matcher::likely, Set.of()), all, tags);
        });
    }

    private void groupsOfBursts(List<Shot> shots, Map<Long, List<Bird>> birds, Set<Refused> refused,
                                Map<Long, Long> groupOf, Map<Long, Tags> tags) {
        Map<Integer, List<Shot>> bursts = shots.stream().filter(Shot::free).collect(Collectors.groupingBy(Shot::burst));
        Map<Long, Shot> byId = shots.stream().collect(Collectors.toMap(Shot::id, Function.identity()));
        Set<Long> used = new HashSet<>(groupOf.values());
        bursts.values().stream().filter(burst -> burst.size() > 1).forEach(burst -> {
            // Taken together is enough, whatever birds are on them. Only the user can keep photos apart.
            BirdMatcher.Parts parts = new BirdMatcher.Parts(burst.stream().map(Shot::id).toList());
            for (Shot one : burst) {
                burst.forEach(other -> parts.join(one.id(), other.id(), refused));
            }
            for (Set<Long> group : parts.joined().values()) {
                // A group keeps its number, so a link to it stays good.
                long number = group.stream().map(byId::get).map(Shot::groupId).filter(Objects::nonNull)
                        .filter(old -> !used.contains(old)).min(Long::compare).orElseGet(this::newGroup);
                used.add(number);
                group.forEach(photo -> groupOf.put(photo, number));
                List<Bird> all = birdsOf(burst.stream().filter(shot -> group.contains(shot.id())).toList(), birds);
                tag(BirdMatcher.sets(all, matcher::clear, Set.of()), all, tags);
            }
        });
    }

    private void tag(List<List<Bird>> sets, List<Bird> all, Map<Long, Tags> tags) {
        for (List<Bird> set : sets) {
            if (set.size() < 2) {
                continue;
            }
            Map<Long, String> names = BirdMatcher.names(set, all, (bird, other) -> BirdMatcher.alike(bird, other) >= limits.alike());
            long number = set.stream().mapToLong(Bird::id).min().orElseThrow();
            for (Bird bird : set) {
                String name = names.get(bird.id());
                // The guide must know the species, as for every other sighting.
                tags.put(bird.id(), new Tags(number, name != null && species.findInfo(name).isPresent() ? name : null));
            }
        }
    }

    long newGroup() {
        return jdbc.sql("select nextval('photo_group_seq')").query(Long.class).single();
    }

    /** Photos, and whole groups, that may show the same bird. Photo id -> the number of the suggestion. */
    private Map<Long, Long> suggestions(List<Shot> shots, Map<Long, List<Bird>> birds, Set<Refused> refused,
                                        Map<Long, Long> groupOf) {
        List<Shot> free = shots.stream().filter(Shot::free).toList(); // in the order they were taken
        BirdMatcher.Parts parts = new BirdMatcher.Parts(free.stream().map(Shot::id).toList());
        Map<Long, List<Shot>> groups = free.stream().filter(shot -> groupOf.containsKey(shot.id()))
                .collect(Collectors.groupingBy(shot -> groupOf.get(shot.id())));
        groups.values().forEach(group -> group.forEach(shot -> parts.join(group.get(0).id(), shot.id(), Set.of())));

        for (int i = 0; i < free.size(); i++) {
            Shot a = free.get(i);
            for (int j = i + 1; j < free.size(); j++) {
                Shot b = free.get(j);
                boolean sameBurst = a.burst() == b.burst();
                if (a.visit() != b.visit() || !sameBurst && seconds(a.takenAt(), b.takenAt()) > limits.laterSeconds()) {
                    break;
                }
                boolean ask = birds.getOrDefault(a.id(), List.of()).stream().anyMatch(one ->
                        birds.getOrDefault(b.id(), List.of()).stream().anyMatch(two -> matcher.worthAsking(one, two)));
                if (ask) {
                    parts.join(a.id(), b.id(), refused);
                }
            }
        }
        Map<Long, Long> result = new HashMap<>();
        parts.joined().forEach((number, members) -> {
            Set<Long> units = members.stream().map(id -> groupOf.getOrDefault(id, -id)).collect(Collectors.toSet());
            if (units.size() > 1) { // else it is a group already
                members.forEach(id -> result.put(id, number));
            }
        });
        return result;
    }

    // ---- what is in the database -------------------------------------------------------------

    /** The photos themselves, those of the same visit, and the rest of the groups of all of these. */
    private List<Shot> shotsAround(long userId, Set<Long> photoIds) {
        record Row(long id, LocalDateTime takenAt, String camera, Long groupId, boolean byHand, Long suggestionId, boolean identified) {}
        List<Row> rows = jdbc.sql("""
                        select id, taken_at, camera, group_id, grouped_by_hand, suggestion_id, status from photo
                        where user_id = :userId order by camera, taken_at, id""")
                .param("userId", userId)
                .query((rs, n) -> new Row(rs.getLong("id"), rs.getObject("taken_at", LocalDateTime.class), rs.getString("camera"),
                        rs.getObject("group_id", Long.class), rs.getBoolean("grouped_by_hand"), rs.getObject("suggestion_id", Long.class),
                        rs.getString("status").equals("CLASSIFIED")))
                .list();
        List<Shot> all = new ArrayList<>();
        int burst = 0;
        int visit = 0;
        Row last = null;
        for (Row row : rows) {
            boolean dated = row.takenAt() != null;
            if (dated) {
                boolean follows = last != null && Objects.equals(last.camera(), row.camera());
                long gap = follows ? seconds(last.takenAt(), row.takenAt()) : Long.MAX_VALUE;
                burst += gap > limits.burstSeconds() ? 1 : 0;
                visit += gap > limits.laterSeconds() ? 1 : 0;
                last = row;
            }
            all.add(new Shot(row.id(), row.takenAt(), row.groupId(), row.byHand(), row.suggestionId(), row.identified(), dated ? burst : 0, dated ? visit : 0));
        }
        Set<Integer> visits = all.stream().filter(shot -> photoIds.contains(shot.id())).map(Shot::visit)
                .filter(number -> number > 0).collect(Collectors.toSet());
        List<Shot> near = all.stream().filter(shot -> photoIds.contains(shot.id()) || visits.contains(shot.visit())).toList();
        Set<Long> groups = near.stream().map(Shot::groupId).filter(Objects::nonNull).collect(Collectors.toSet());
        Set<Long> nearIds = near.stream().map(Shot::id).collect(Collectors.toSet());
        // A burst group lies inside one visit; a member from elsewhere is in a group made by hand.
        return all.stream().filter(shot -> nearIds.contains(shot.id()) || shot.groupId() != null && groups.contains(shot.groupId())).toList();
    }

    private static long seconds(LocalDateTime from, LocalDateTime to) {
        return Math.abs(Duration.between(from, to).toSeconds());
    }

    /** The birds of each photo, without the ones the user set aside. Puts the tags they have now in {@code tags}. */
    private Map<Long, List<Bird>> birdsOn(Set<Long> photoIds, Map<Long, Tags> tags) {
        Map<Long, List<Bird>> result = new HashMap<>();
        jdbc.sql("""
                        select id, photo_id, fingerprint, lower(top_label) as guess, needs_review, review_status,
                               confirmed_species, same_bird_id, group_species,
                               not_sure, wrong_species
                        from detection where photo_id in (:ids) order by id""")
                .param("ids", photoIds)
                .query(rs -> {
                    long id = rs.getLong("id");
                    tags.put(id, new Tags(rs.getObject("same_bird_id", Long.class), rs.getString("group_species")));
                    String status = rs.getString("review_status");
                    if (ReviewStatus.valueOf(status).isSetAside()) {
                        return;
                    }
                    boolean open = status.equals("UNREVIEWED") && (rs.getBoolean("needs_review")
                            || rs.getBoolean("not_sure") || rs.getString("wrong_species") != null);
                    String confirmed = rs.getString("confirmed_species");
                    Bird bird = new Bird(id, rs.getLong("photo_id"), numbers(rs.getBytes("fingerprint")), rs.getString("guess"),
                            confirmed != null ? confirmed : open ? null : rs.getString("guess"), open,
                            rs.getString("wrong_species"));
                    result.computeIfAbsent(bird.photoId(), key -> new ArrayList<>()).add(bird);
                });
        return result;
    }

    private static List<Bird> birdsOf(List<Shot> shots, Map<Long, List<Bird>> birds) {
        return shots.stream().flatMap(shot -> birds.getOrDefault(shot.id(), List.of()).stream()).toList();
    }

    private static float[] numbers(byte[] bytes) {
        if (bytes == null) {
            return null;
        }
        float[] result = new float[bytes.length / Float.BYTES];
        ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN).asFloatBuffer().get(result);
        return result;
    }

    private Set<Refused> refusedAmong(Set<Long> photoIds) {
        return new HashSet<>(jdbc.sql("select photo_a, photo_b from photo_not_same where photo_a in (:ids) and photo_b in (:ids)")
                .param("ids", photoIds).query((rs, n) -> new Refused(rs.getLong("photo_a"), rs.getLong("photo_b"))).list());
    }
}
