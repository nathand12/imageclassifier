package com.example.imageclassifier.repository;

import com.example.imageclassifier.dto.SightingRowDto;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * The My sightings list: one row per species the user has seen. Photos taken together (a group)
 * count once: as many birds as the photo of the group that shows the most.
 */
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
                        with seen as (
                            select s.species_id, s.detection_id, s.seen_at, p.id as photo_id,
                                   coalesce('group ' || p.group_id, 'photo ' || p.id) as moment
                            from sighting s
                            left join detection d on d.id = s.detection_id
                            left join photo p on p.id = d.photo_id
                            where s.user_id = :userId),
                        per_photo as (
                            select species_id, moment, count(*) as birds from seen
                            where detection_id is not null group by species_id, moment, photo_id),
                        per_moment as (
                            select species_id, max(birds) as birds from per_photo group by species_id, moment),
                        on_photos as (
                            select species_id, sum(birds) as birds from per_moment group by species_id)
                        select s.species_id, sp.common_name, cast(sp.colors as text) as colors, %s as photo,
                               count(*) filter (where s.detection_id is null) as manual,
                               count(*) filter (where s.detection_id is null) + coalesce(max(o.birds), 0) as total,
                               min(s.seen_at) as first_seen, max(s.seen_at) as last_seen
                        from seen s join species sp on sp.id = s.species_id
                        left join on_photos o on o.species_id = s.species_id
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
