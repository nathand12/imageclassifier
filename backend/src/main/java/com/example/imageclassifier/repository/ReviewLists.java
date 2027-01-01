package com.example.imageclassifier.repository;

import java.sql.ResultSet;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * The lists of the review page. Every bird is in exactly one of them, by what the user said about it:
 *
 * to_review: the model was unsure and nobody looked at it. wrong_guess: the user said no to the guess.
 * not_sure, too_blurry, not_a_bird, discarded: what the user said. reviewed: the user gave it a name.
 * automatic: the model was sure and nobody looked at it. (by_group: an unsure bird with a name from
 * another photo; nothing to ask, so the page does not show it.)
 *
 * All photos of a group that show the same bird, without a name or with the same one from the user, are one
 * entry: the one where the model was the most sure. They are in the same list, also when a photo joins them later.
 */
@Repository
public class ReviewLists {

    public static final String TO_REVIEW = "to_review";
    public static final Set<String> NAMES = Set.of(TO_REVIEW, "wrong_guess", "not_sure", "too_blurry", "not_a_bird",
            "discarded", "reviewed", "automatic");

    /** The model was unsure about bird d, or the user is. */
    static final String UNSURE = "(d.needs_review or d.not_sure or d.wrong_species is not null)";
    /** Unsure, and it has no name at all. */
    static final String OPEN = "(d.review_status = 'UNREVIEWED' and d.group_species is null and " + UNSURE + ")";

    private static final String LIST = """
            case when d.review_status = 'TOO_BLURRY' then 'too_blurry'
                 when d.review_status = 'REJECTED' then 'not_a_bird'
                 when d.review_status = 'UNRELIABLE' then 'discarded'
                 when d.review_status <> 'UNREVIEWED' then 'reviewed'
                 when d.group_species is not null then 'by_group'
                 when not %s then 'automatic'
                 when d.not_sure or %s then 'not_sure'
                 when d.wrong_species is not null or %s then 'wrong_guess'
                 else 'to_review' end""".formatted(UNSURE, sameBird("o.not_sure"), sameBird("o.wrong_species is not null"));
    private static final String BETTER =
            "(o.top_confidence > d.top_confidence or o.top_confidence = d.top_confidence and o.id < d.id)";
    private static final String ENTRIES = """
             from (select d.id, d.reviewed_at, p.id as photo_id, p.uploaded_at, %s as list
                   from detection d join photo p on p.id = d.photo_id
                   where p.user_id = :userId and not (%s and %s)
                     and not exists (select 1 from detection o where o.same_bird_id = d.same_bird_id and o.id <> d.id
                                     and o.confirmed_species = d.confirmed_species and %s)) e
            """.formatted(LIST, OPEN, sameBird(BETTER), BETTER);

    private final JdbcClient jdbc;

    public ReviewLists(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** Another photo of the same bird, also without a name, for which the condition holds. */
    private static String sameBird(String condition) {
        return "exists (select 1 from detection o where o.same_bird_id = d.same_bird_id and o.id <> d.id and "
                + OPEN.replace("d.", "o.") + " and " + condition + ")";
    }

    /** The birds of a list, on photos uploaded from one moment up to another. What the user answered last comes first. */
    public List<Long> birds(long userId, String list, Instant from, Instant to, int limit) {
        boolean answered = !list.equals(TO_REVIEW) && !list.equals("automatic");
        return where("select e.id", userId, list, from, to, " order by " + (answered ? "e.reviewed_at desc nulls last, " : "")
                + "e.uploaded_at desc, e.photo_id desc, e.id limit " + limit).query(Long.class).list();
    }

    public long count(long userId, String list, Instant from, Instant to) {
        return where("select count(*)", userId, list, from, to, "").query(Long.class).single();
    }

    private JdbcClient.StatementSpec where(String select, long userId, String list, Instant from, Instant to, String order) {
        return jdbc.sql(select + ENTRIES + " where e.list = :list and e.uploaded_at >= :from and e.uploaded_at < :to" + order)
                .param("userId", userId).param("list", list)
                .param("from", from.atOffset(ZoneOffset.UTC)).param("to", to.atOffset(ZoneOffset.UTC));
    }

    /** How many birds each list has; an empty one is missing. */
    public Map<String, Long> counts(long userId) {
        record Count(String list, long birds) {}
        return jdbc.sql("select e.list, count(*) as birds" + ENTRIES + " group by e.list").param("userId", userId)
                .query((ResultSet rs, int row) -> new Count(rs.getString("list"), rs.getLong("birds"))).list()
                .stream().collect(Collectors.toMap(Count::list, Count::birds));
    }

    /** When the photo of each bird to review was uploaded. */
    public List<Instant> waitingSince(long userId) {
        return jdbc.sql("select e.uploaded_at" + ENTRIES + " where e.list = '" + TO_REVIEW + "'").param("userId", userId)
                .query((rs, row) -> rs.getObject(1, OffsetDateTime.class).toInstant()).list();
    }
}
