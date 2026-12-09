package com.example.imageclassifier.repository;

import com.example.imageclassifier.model.Sighting;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface SightingRepository extends JpaRepository<Sighting, Long> {

    Optional<Sighting> findByDetectionId(Long detectionId);

    /** The newest manual sighting (no detection) of a species. */
    Optional<Sighting> findFirstByUserIdAndSpeciesIdAndDetectionIdIsNullOrderByIdDesc(Long userId, String speciesId);
}
