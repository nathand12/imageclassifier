package com.example.imageclassifier.repository;

import com.example.imageclassifier.dto.PhotoSpeciesDto;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Finds a user's photos by species tag, text, state and order.
 *
 * Every bird that was not rejected is a tag: the species the user chose, else the model's best guess.
 * A bird still needs the user when the model was unsure and nobody looked at it yet.
 */
@Repository
public class PhotoSearch {

    /** show: all, review, spotted or nobird. species, q: "" when not used. */
    public record Filter(String show, String species, String q, String sort) {}

    private static final Map<String, String> SHOW = Map.of(
            "all", "true",
            "review", "exists (select 1 from detection d where d.photo_id = p.id and " + unsure() + ")",
            "spotted", "exists (select 1 from detection d where d.photo_id = p.id"
                    + " and d.review_status <> 'REJECTED' and not " + unsure() + ")",
            "nobird", "p.status = 'CLASSIFIED' and not exists (select 1 from detection d"
                    + " where d.photo_id = p.id and d.review_status <> 'REJECTED')");

    // A photo without a camera date is sorted by the day it was uploaded.
    private static final String TAKEN = "coalesce(p.taken_at, p.uploaded_at at time zone 'UTC')";
    private static final Map<String, String> SORT = Map.of(
            "uploaded", "p.uploaded_at desc, p.id desc",
            "newest", TAKEN + " desc, p.id desc",
            "oldest", TAKEN + ", p.id",
            "place", "p.place nulls last, " + TAKEN + " desc, p.id desc");

    private static final String TAG = "coalesce(d.confirmed_species, lower(d.top_label))";
    private static final String WHERE = """
            p.user_id = :userId and %%s
            and (:species = '' or exists (select 1 from detection d
                where d.photo_id = p.id and d.review_status <> 'REJECTED' and %1$s = :species))
            and (:q = '' or %2$s like :pattern or %3$s like :pattern
                or exists (select 1 from detection d join species s on s.id = %1$s
                    where d.photo_id = p.id and d.review_status <> 'REJECTED'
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
        return jdbc.sql("select count(*) from photo p where " + where(filter))
                .params(params(userId, filter)).query(Long.class).single();
    }

    /** How many photos each "show" value has, and how many birds wait for a review. */
    public Map<String, Long> counts(long userId) {
        String columns = SHOW.entrySet().stream()
                .map(show -> "count(*) filter (where " + show.getValue() + ") as " + show.getKey())
                .collect(Collectors.joining(", "));
        Map<String, Long> result = new HashMap<>();
        jdbc.sql("select " + columns + ", (select count(*) from detection d join photo o on o.id = d.photo_id"
                        + " where o.user_id = :userId and " + unsure() + ") as birds from photo p where p.user_id = :userId")
                .param("userId", userId).query().singleRow()
                .forEach((name, count) -> result.put(name, ((Number) count).longValue()));
        return result;
    }

    public List<Long> ids(long userId, Filter filter, int limit, long offset) {
        return jdbc.sql("select p.id from photo p where " + where(filter)
                        + " order by " + SORT.get(filter.sort()) + " limit :limit offset :offset")
                .params(params(userId, filter)).param("limit", limit).param("offset", offset)
                .query(Long.class).list();
    }

    /** The species on the user's photos, for the filter list. */
    public List<PhotoSpeciesDto> speciesOf(long userId) {
        return jdbc.sql("""
                        select s.id, s.common_name, cast(s.colors as text) as colors, count(distinct p.id) as photos
                        from photo p join detection d on d.photo_id = p.id join species s on s.id = %s
                        where p.user_id = :userId and d.review_status <> 'REJECTED'
                        group by s.id order by s.common_name""".formatted(TAG))
                .param("userId", userId)
                .query((rs, row) -> new PhotoSpeciesDto(rs.getString("id"), rs.getString("common_name"),
                        species.readColors(rs.getString("colors")), rs.getInt("photos")))
                .list();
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
        params.put("q", filter.q());
        params.put("pattern", "%" + singular + "%");
        return params;
    }

    private static String unsure() {
        return "(d.review_status = 'UNREVIEWED' and d.needs_review)";
    }

    // "Steller's Jay" -> "stellers jay", "Black-capped" -> "black capped"
    private static String plain(String column) {
        return "regexp_replace(translate(lower(" + column + "), '''’', ''), '[^a-z0-9]+', ' ', 'g')";
    }
}
