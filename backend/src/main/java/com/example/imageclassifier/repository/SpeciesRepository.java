package com.example.imageclassifier.repository;

import com.example.imageclassifier.dto.BirdPhotoDto;
import com.example.imageclassifier.dto.BirdSummaryDto;
import com.example.imageclassifier.dto.ColorsDto;
import com.example.imageclassifier.model.SpeciesInfo;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import tools.jackson.databind.json.JsonMapper;

/**
 * Reads and writes the species table with plain SQL. (The table is filled in bulk and read
 * as raw JSON, so JPA entities would add nothing.)
 */
@Repository
public class SpeciesRepository {

    private final JdbcClient jdbc;
    private final JdbcTemplate template;
    private final JsonMapper json;

    public SpeciesRepository(JdbcClient jdbc, JdbcTemplate template, JsonMapper json) {
        this.jdbc = jdbc;
        this.template = template;
        this.json = json;
    }

    public Optional<SpeciesInfo> findInfo(String id) {
        return jdbc.sql("select id, common_name, scientific_name, cast(colors as text) as colors from species where id = :id")
                .param("id", id)
                .query(this::toInfo)
                .optional();
    }

    /** Looks up many species at once. Ids that are not in the table are simply missing from the map. */
    public Map<String, SpeciesInfo> findInfos(Collection<String> ids) {
        Map<String, SpeciesInfo> result = new HashMap<>();
        if (ids.isEmpty()) {
            return result;
        }
        jdbc.sql("select id, common_name, scientific_name, cast(colors as text) as colors from species where id in (:ids)")
                .param("ids", ids)
                .query(this::toInfo)
                .list()
                .forEach(info -> result.put(info.id(), info));
        return result;
    }

    /** The stored record as JSON text, exactly what GET /api/birds/{id} returns. */
    public Optional<String> findDataJson(String id) {
        return jdbc.sql("select cast(data as text) from species where id = :id")
                .param("id", id)
                .query(String.class)
                .optional();
    }

    public long count() {
        return jdbc.sql("select count(*) from species").query(Long.class).single();
    }

    /** q and habitat are "" when not used. */
    public long countBirds(String q, String habitat) {
        return jdbc.sql("select count(*) from species where " + FILTER)
                .params(filterParams(q, habitat))
                .query(Long.class).single();
    }

    public List<BirdSummaryDto> searchBirds(String q, String habitat, int limit, long offset) {
        return jdbc.sql("""
                        select id, common_name, scientific_name, family_common, habitat_primary,
                               cast(colors as text) as colors,
                               cast(coalesce(data #> '{media,photos,0}',
                                   case when data #>> '{media,image_url}' is not null then jsonb_build_object(
                                       'url', data #>> '{media,image_url}',
                                       'thumb_url', null,
                                       'page', data #>> '{media,image_page}',
                                       'license', data #>> '{media,image_license}',
                                       'credit', data #>> '{media,image_credit}',
                                       'source', data #>> '{media,image_source}',
                                       'sex', null) end) as text) as photo
                        from species where %s
                        order by common_name, id
                        limit :limit offset :offset""".formatted(FILTER))
                .params(filterParams(q, habitat))
                .param("limit", limit)
                .param("offset", offset)
                .query((rs, row) -> new BirdSummaryDto(rs.getString("id"), rs.getString("common_name"),
                        rs.getString("scientific_name"), rs.getString("family_common"),
                        rs.getString("habitat_primary"), readColors(rs.getString("colors")), readPhoto(rs.getString("photo"))))
                .list();
    }

    // ---- import support ----------------------------------------------------------------------

    /** Hash of the file that was imported last, or null if nothing was imported yet. */
    public Optional<String> importedFileHash() {
        return jdbc.sql("select file_sha256 from species_import where id = 1").query(String.class).optional();
    }

    public void upsertAll(List<SpeciesRow> rows) {
        template.batchUpdate("""
                insert into species (id, label, common_name, scientific_name, family_common, habitat_primary, colors, data)
                values (?, ?, ?, ?, ?, ?, ?::jsonb, ?::jsonb)
                on conflict (id) do update set
                    label = excluded.label, common_name = excluded.common_name,
                    scientific_name = excluded.scientific_name, family_common = excluded.family_common,
                    habitat_primary = excluded.habitat_primary, colors = excluded.colors, data = excluded.data
                """, rows, 200, (ps, row) -> {
            ps.setString(1, row.id());
            ps.setString(2, row.label());
            ps.setString(3, row.commonName());
            ps.setString(4, row.scientificName());
            ps.setString(5, row.familyCommon());
            ps.setString(6, row.habitatPrimary());
            ps.setString(7, row.colorsJson());
            ps.setString(8, row.dataJson());
        });
    }

    public void saveImportMarker(String fileHash, int speciesCount) {
        jdbc.sql("""
                insert into species_import (id, file_sha256, species_count) values (1, :hash, :count)
                on conflict (id) do update set file_sha256 = :hash, species_count = :count, imported_at = now()
                """).param("hash", fileHash).param("count", speciesCount).update();
    }

    public int importedCount() {
        return jdbc.sql("select species_count from species_import where id = 1").query(Integer.class)
                .optional().orElse(-1);
    }

    /** One species ready to be written. */
    public record SpeciesRow(String id, String label, String commonName, String scientificName,
                             String familyCommon, String habitatPrimary, String colorsJson, String dataJson) {}

    // ---- helpers -----------------------------------------------------------------------------

    private static final String FILTER = """
            (:q = '' or lower(common_name) like :pattern escape '\\' or lower(scientific_name) like :pattern escape '\\')
            and (:habitat = '' or lower(habitat_primary) = lower(:habitat))""";

    private Map<String, Object> filterParams(String q, String habitat) {
        String escaped = q.toLowerCase().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
        return Map.of("q", q, "pattern", "%" + escaped + "%", "habitat", habitat);
    }

    private SpeciesInfo toInfo(ResultSet rs, int row) throws SQLException {
        return new SpeciesInfo(rs.getString("id"), rs.getString("common_name"), rs.getString("scientific_name"),
                readColors(rs.getString("colors")));
    }

    public ColorsDto readColors(String colorsJson) {
        try {
            return json.readValue(colorsJson, ColorsDto.class);
        } catch (RuntimeException e) {
            return ColorsDto.empty();
        }
    }

    /** The photo JSON from the list query; null when the bird has no photo (or the JSON is unreadable). */
    BirdPhotoDto readPhoto(String photoJson) {
        if (photoJson == null) {
            return null;
        }
        try {
            return json.readValue(photoJson, BirdPhotoDto.class);
        } catch (RuntimeException e) {
            return null;
        }
    }
}
