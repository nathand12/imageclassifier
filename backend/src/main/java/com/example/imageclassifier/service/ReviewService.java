package com.example.imageclassifier.service;

import com.example.imageclassifier.controller.ApiException;
import com.example.imageclassifier.dto.BoxDto;
import com.example.imageclassifier.dto.DetectionDto;
import com.example.imageclassifier.dto.PageResponse;
import com.example.imageclassifier.dto.ReviewItemDto;
import com.example.imageclassifier.dto.ReviewRequest;
import com.example.imageclassifier.model.Detection;
import com.example.imageclassifier.model.Photo;
import com.example.imageclassifier.model.ReviewStatus;
import com.example.imageclassifier.repository.DetectionRepository;
import com.example.imageclassifier.repository.PhotoRepository;
import com.example.imageclassifier.repository.SpeciesRepository;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.stream.Collectors;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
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
    private final TagSightings tagSightings;
    private final SpeciesRepository species;
    private final PhotoMapper mapper;
    private final FileStorage storage;
    private final ExifReader exifReader;
    private final BirdCropper cropper;

    public ReviewService(DetectionRepository detections, PhotoRepository photos, TagSightings tagSightings,
                         SpeciesRepository species, PhotoMapper mapper, FileStorage storage,
                         ExifReader exifReader, BirdCropper cropper) {
        this.detections = detections;
        this.photos = photos;
        this.tagSightings = tagSightings;
        this.species = species;
        this.mapper = mapper;
        this.storage = storage;
        this.exifReader = exifReader;
        this.cropper = cropper;
    }

    /** The birds that wait for the user, at most {@code limit}; total counts all of them. */
    public PageResponse<ReviewItemDto> waiting(long userId, int limit) {
        Page<Detection> page = detections.findWaiting(userId, PageRequest.of(0, limit));
        List<Long> photoIds = page.stream().map(Detection::getPhotoId).distinct().toList();
        Map<Long, Photo> byId = photos.findAllById(photoIds).stream().collect(Collectors.toMap(Photo::getId, p -> p));
        return new PageResponse<>(mapper.toReviewItems(page.getContent(), byId), page.getTotalElements(), null);
    }

    /** A JPEG of the bird and its surroundings, cut from the original photo. */
    public byte[] crop(long userId, long detectionId) {
        Detection bird = detections.findOwned(detectionId, userId).orElseThrow(ApiException::notFoundDetection);
        Photo photo = photos.findById(bird.getPhotoId()).orElseThrow(ApiException::notFoundDetection);
        if (storage.exists(bird.getCropPath())) {
            return storage.read(bird.getCropPath());
        }
        byte[] original = storage.read(photo.getFilePath());
        BoxDto box = new BoxDto(bird.getBoxX1(), bird.getBoxY1(), bird.getBoxX2(), bird.getBoxY2());
        try {
            return cropper.cut(original, exifReader.read(original).orientation(),
                    BirdCropper.area(box, photo.getWidth(), photo.getHeight()), photo.getWidth(), photo.getHeight());
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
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
        tagSightings.update(photo, detection);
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
}
