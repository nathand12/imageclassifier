package com.example.imageclassifier.service;

import com.example.imageclassifier.model.Detection;
import com.example.imageclassifier.model.Photo;
import com.example.imageclassifier.model.ReviewStatus;
import com.example.imageclassifier.model.Sighting;
import com.example.imageclassifier.repository.SightingRepository;
import com.example.imageclassifier.repository.SpeciesRepository;
import java.time.ZoneOffset;
import org.springframework.stereotype.Component;

/**
 * Keeps the life list in step with the birds tagged on photos. A bird has exactly one sighting when
 * the user named it, or when the model was sure and the user did not object. A bird the model was
 * unsure about counts only after a review, or when a sure photo of the same bird gives it a name.
 */
@Component
public class TagSightings {

    private final SightingRepository sightings;
    private final SpeciesRepository species;

    public TagSightings(SightingRepository sightings, SpeciesRepository species) {
        this.sightings = sightings;
        this.species = species;
    }

    /** Call inside the transaction that changed the detection. */
    public void update(Photo photo, Detection detection) {
        sightings.findByDetectionId(detection.getId()).ifPresent(sightings::delete);
        sightings.flush(); // the delete must happen before the insert (detection_id is unique)

        String speciesId = speciesSeen(detection);
        if (speciesId == null) {
            return;
        }
        Sighting sighting = new Sighting();
        sighting.setUserId(photo.getUserId());
        sighting.setSpeciesId(speciesId);
        sighting.setDetectionId(detection.getId());
        // When the photo was taken, or when it was uploaded if the camera did not say.
        sighting.setSeenAt(photo.getTakenAt() != null
                ? photo.getTakenAt().toInstant(ZoneOffset.UTC) : photo.getUploadedAt());
        sightings.save(sighting);
    }

    private String speciesSeen(Detection detection) {
        if (detection.getConfirmedSpecies() != null) {
            return detection.getConfirmedSpecies();
        }
        if (detection.isNamedByGroup()) {
            return detection.getGroupSpecies();
        }
        if (detection.getReviewStatus() != ReviewStatus.UNREVIEWED || detection.isUnsure()) {
            return null;
        }
        String id = PhotoMapper.idOf(detection.getTopLabel());
        return species.findInfo(id).isPresent() ? id : null;
    }
}
