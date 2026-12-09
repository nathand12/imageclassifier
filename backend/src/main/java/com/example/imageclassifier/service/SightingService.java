package com.example.imageclassifier.service;

import com.example.imageclassifier.controller.ApiException;
import com.example.imageclassifier.dto.SightingRowDto;
import com.example.imageclassifier.model.Sighting;
import com.example.imageclassifier.repository.SightingQuery;
import com.example.imageclassifier.repository.SightingRepository;
import com.example.imageclassifier.repository.SpeciesRepository;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** The + and - buttons, and the sightings list. Sightings made from photos are in ReviewService. */
@Service
public class SightingService {

    private final SightingRepository sightings;
    private final SightingQuery query;
    private final SpeciesRepository species;

    public SightingService(SightingRepository sightings, SightingQuery query, SpeciesRepository species) {
        this.sightings = sightings;
        this.query = query;
        this.species = species;
    }

    @Transactional(readOnly = true)
    public List<SightingRowDto> list(long userId) {
        return query.rowsFor(userId);
    }

    @Transactional
    public List<SightingRowDto> addManual(long userId, String speciesId) {
        String id = speciesId.trim().toLowerCase(Locale.ROOT);
        if (species.findInfo(id).isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "We don't know a species called '" + speciesId + "'.");
        }
        Sighting sighting = new Sighting();
        sighting.setUserId(userId);
        sighting.setSpeciesId(id);
        sighting.setSeenAt(Instant.now());
        sightings.save(sighting);
        return query.rowsFor(userId);
    }

    /** Removes the newest sighting made with +. Sightings that come from photos are never touched. */
    @Transactional
    public List<SightingRowDto> removeLatestManual(long userId, String speciesId) {
        Sighting latest = sightings
                .findFirstByUserIdAndSpeciesIdAndDetectionIdIsNullOrderByIdDesc(userId, speciesId.trim().toLowerCase(Locale.ROOT))
                .orElseThrow(() -> new ApiException(HttpStatus.CONFLICT, "There is no sighting to remove."));
        sightings.delete(latest);
        sightings.flush();
        return query.rowsFor(userId);
    }
}
