package com.example.imageclassifier.service;

import com.example.imageclassifier.controller.ApiException;
import com.example.imageclassifier.dto.DetectionDto;
import com.example.imageclassifier.dto.ReviewRequest;
import com.example.imageclassifier.model.Detection;
import com.example.imageclassifier.model.Photo;
import com.example.imageclassifier.model.ReviewStatus;
import com.example.imageclassifier.model.Sighting;
import com.example.imageclassifier.repository.DetectionRepository;
import com.example.imageclassifier.repository.PhotoRepository;
import com.example.imageclassifier.repository.SightingRepository;
import com.example.imageclassifier.repository.SpeciesRepository;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Locale;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The user's answer to "is this bird right?": confirm, correct, reject or undo.
 * The detection and its sighting change in the same transaction, so they can never disagree.
 */
@Service
public class ReviewService {

    private final DetectionRepository detections;
    private final PhotoRepository photos;
    private final SightingRepository sightings;
    private final SpeciesRepository species;
    private final PhotoMapper mapper;

    public ReviewService(DetectionRepository detections, PhotoRepository photos, SightingRepository sightings,
                         SpeciesRepository species, PhotoMapper mapper) {
        this.detections = detections;
        this.photos = photos;
        this.sightings = sightings;
        this.species = species;
        this.mapper = mapper;
    }

    @Transactional
    public DetectionDto review(long userId, long detectionId, ReviewRequest request) {
        // Not found and "not yours" look the same on purpose (see PhotoService.requireOwned).
        Detection detection = detections.findOwned(detectionId, userId).orElseThrow(ApiException::notFoundDetection);
        Photo photo = photos.findById(detection.getPhotoId()).orElseThrow(ApiException::notFoundDetection);

        switch (request.action().toLowerCase(Locale.ROOT)) {
            case "confirm" -> setSpecies(detection, bestGuessSpeciesId(detection), ReviewStatus.CONFIRMED);
            case "correct" -> correct(detection, request.species());
            case "reject" -> setSpecies(detection, null, ReviewStatus.REJECTED);
            case "undo" -> setSpecies(detection, null, ReviewStatus.UNREVIEWED);
            default -> throw new ApiException(HttpStatus.BAD_REQUEST,
                    "Unknown action '" + request.action() + "'. Use confirm, correct, reject or undo.");
        }
        detection.setReviewedAt(Instant.now());
        detections.save(detection);
        replaceSighting(userId, photo, detection);
        return mapper.toDetectionDto(detection);
    }

    private void correct(Detection detection, String speciesId) {
        if (speciesId == null || speciesId.isBlank()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Tell us which species it is (the 'species' field).");
        }
        String id = speciesId.trim().toLowerCase(Locale.ROOT);
        if (species.findInfo(id).isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "We don't know a species called '" + speciesId + "'.");
        }
        // Correcting to the species the model already guessed is just a confirmation.
        boolean sameAsBestGuess = id.equals(PhotoMapper.idOf(detection.getTopLabel()));
        setSpecies(detection, id, sameAsBestGuess ? ReviewStatus.CONFIRMED : ReviewStatus.CORRECTED);
    }

    private String bestGuessSpeciesId(Detection detection) {
        String id = PhotoMapper.idOf(detection.getTopLabel());
        if (species.findInfo(id).isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST,
                    "The best guess is not in our species list. Pick the species yourself instead.");
        }
        return id;
    }

    private void setSpecies(Detection detection, String speciesId, ReviewStatus status) {
        detection.setReviewStatus(status);
        detection.setConfirmedSpecies(speciesId);
    }

    /** A confirmed or corrected detection has exactly one sighting; every other state has none. */
    private void replaceSighting(long userId, Photo photo, Detection detection) {
        sightings.findByDetectionId(detection.getId()).ifPresent(sightings::delete);
        sightings.flush(); // the delete must happen before the insert (detection_id is unique)

        if (detection.getReviewStatus() == ReviewStatus.CONFIRMED || detection.getReviewStatus() == ReviewStatus.CORRECTED) {
            Sighting sighting = new Sighting();
            sighting.setUserId(userId);
            sighting.setSpeciesId(detection.getConfirmedSpecies());
            sighting.setDetectionId(detection.getId());
            // When the photo was taken, or when it was uploaded if the camera did not say.
            sighting.setSeenAt(photo.getTakenAt() != null
                    ? photo.getTakenAt().toInstant(ZoneOffset.UTC) : photo.getUploadedAt());
            sightings.save(sighting);
        }
    }
}
