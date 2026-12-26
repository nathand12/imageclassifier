package com.example.imageclassifier.repository;

import com.example.imageclassifier.dto.SightingRowDto;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** The My sightings list: one row per species the user has seen. */
@Repository
public class SightingQuery {

    private final JdbcClient jdbc;
    private final SpeciesRepository species;

    public SightingQuery(JdbcClient jdbc, SpeciesRepository species) {
        this.jdbc = jdbc;
        this.species = species;
    }

    public List<SightingRowDto> rowsFor(long userId) {
        return jdbc.sql("""
                        select s.species_id, sp.common_name, cast(sp.colors as text) as colors, %s as photo,
                               count(*) as total,
                               count(*) filter (where s.detection_id is null) as manual,
                               min(s.seen_at) as first_seen, max(s.seen_at) as last_seen
                        from sighting s join species sp on sp.id = s.species_id
                        where s.user_id = :userId
                        group by s.species_id, sp.id
                        order by last_seen desc, s.species_id""".formatted(SpeciesRepository.photoSql("sp.data")))
                .param("userId", userId)
                .query(this::toRow)
                .list();
    }

    private SightingRowDto toRow(ResultSet rs, int rowNumber) throws SQLException {
        return new SightingRowDto(rs.getString("species_id"), rs.getString("common_name"),
                rs.getInt("total"), rs.getInt("manual"),
                rs.getObject("first_seen", OffsetDateTime.class).toInstant().truncatedTo(java.time.temporal.ChronoUnit.SECONDS),
                rs.getObject("last_seen", OffsetDateTime.class).toInstant().truncatedTo(java.time.temporal.ChronoUnit.SECONDS),
                species.readColors(rs.getString("colors")), species.readPhoto(rs.getString("photo")));
    }
}
