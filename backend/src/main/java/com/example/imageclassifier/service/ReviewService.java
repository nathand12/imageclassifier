package com.example.imageclassifier.service;

import com.example.imageclassifier.controller.ApiException;
import com.example.imageclassifier.dto.BoxDto;
import com.example.imageclassifier.dto.DetectionDto;
import com.example.imageclassifier.dto.PageResponse;
import com.example.imageclassifier.dto.ReviewDayDto;
import com.example.imageclassifier.dto.ReviewItemDto;
import com.example.imageclassifier.dto.ReviewRequest;
import com.example.imageclassifier.model.Detection;
import com.example.imageclassifier.model.Photo;
import com.example.imageclassifier.model.ReviewStatus;
import com.example.imageclassifier.repository.DetectionRepository;
import com.example.imageclassifier.repository.PhotoRepository;
import com.example.imageclassifier.repository.ReviewLists;
import com.example.imageclassifier.repository.SpeciesRepository;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.TreeSet;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The user's answer to "is this bird right?": a name, no, not sure, a reason to leave it out, or undo.
 * The detection and its sighting change in the same transaction, so they can never disagree.
 */
@Service
public class ReviewService {

    private final DetectionRepository detections;
    private final ReviewLists lists;
    private final PhotoRepository photos;
    private final TagSightings tagSightings;
    private final SpeciesRepository species;
    private final PhotoMapper mapper;
    private final FileStorage storage;
    private final ExifReader exifReader;
    private final BirdCropper cropper;
    private final BurstGroups bursts;
    private final LocalGuesses localGuesses;

    public ReviewService(DetectionRepository detections, ReviewLists lists, PhotoRepository photos, TagSightings tagSightings,
                         SpeciesRepository species, PhotoMapper mapper, FileStorage storage,
                         ExifReader exifReader, BirdCropper cropper, BurstGroups bursts,
                         LocalGuesses localGuesses) {
        this.detections = detections;
        this.lists = lists;
        this.photos = photos;
        this.tagSightings = tagSightings;
        this.species = species;
        this.mapper = mapper;
        this.storage = storage;
        this.exifReader = exifReader;
        this.cropper = cropper;
        this.bursts = bursts;
        this.localGuesses = localGuesses;
    }

    /**
     * The birds of one list of the review page (see ReviewLists), at most {@code limit}; total counts all of them.
     *
     * @param day only photos identified on this day in the user's time zone; null for all
     */
    public PageResponse<ReviewItemDto> birds(long userId, String list, LocalDate day, ZoneId zone, int limit) {
        if (!ReviewLists.NAMES.contains(list)) {
            throw new ApiException(HttpStatus.BAD_REQUEST,
                    "Unknown list '" + list + "'. Use one of " + String.join(", ", new TreeSet<>(ReviewLists.NAMES)) + ".");
        }
        Instant from = day == null ? Instant.EPOCH : day.atStartOfDay(zone).toInstant();
        Instant to = (day == null ? LocalDate.now(zone).plusYears(1) : day.plusDays(1)).atStartOfDay(zone).toInstant();
        List<Long> ids = lists.birds(userId, list, from, to, limit);
        Map<Long, Detection> byId = detections.findAllById(ids).stream().collect(Collectors.toMap(Detection::getId, d -> d));
        List<Detection> birds = ids.stream().map(byId::get).filter(Objects::nonNull).toList();
        Map<Long, Photo> photoOf = photos.findAllById(birds.stream().map(Detection::getPhotoId).distinct().toList())
                .stream().collect(Collectors.toMap(Photo::getId, p -> p));
        return new PageResponse<>(mapper.toReviewItems(birds, photoOf), lists.count(userId, list, from, to), null);
    }

    /** The days on which the photos of the birds to review were identified, newest first. */
    public List<ReviewDayDto> waitingDays(long userId, ZoneId zone) {
        return lists.waitingSince(userId).stream()
                .collect(Collectors.groupingBy(at -> LocalDate.ofInstant(at, zone), Collectors.counting()))
                .entrySet().stream().map(day -> new ReviewDayDto(day.getKey(), day.getValue()))
                .sorted(Comparator.comparing(ReviewDayDto::day).reversed()).toList();
    }

    public Map<String, Long> counts(long userId) {
        Map<String, Long> birds = lists.counts(userId);
        return ReviewLists.NAMES.stream().collect(Collectors.toMap(list -> list, list -> birds.getOrDefault(list, 0L)));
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

    /**
     * One answer for the same bird on all photos it was shown for. Each of them keeps it: a name that is only
     * borrowed within the group can be withdrawn by a later answer, and the user would be asked again.
     */
    @Transactional
    public DetectionDto review(long userId, long detectionId, ReviewRequest request) {
        bursts.lock(userId);
        String before = detections.findOwned(detectionId, userId).map(Detection::getConfirmedSpecies).orElse(null);
        Detection detection = answer(userId, detectionId, request);
        String name = detection.getConfirmedSpecies();
        ReviewRequest same = name == null ? request : new ReviewRequest("correct", name);
        List<Long> photoIds = new ArrayList<>(List.of(detection.getPhotoId()));
        for (Long other : request.also() == null ? List.<Long>of() : request.also()) {
            Detection bird = detections.findOwned(other, userId).orElse(null);
            // Deleted since, or it got another name on its own page: that answer stays.
            if (bird == null || bird.getConfirmedSpecies() != null && !bird.getConfirmedSpecies().equals(before)) {
                continue;
            }
            photoIds.add(bird.getPhotoId());
            answer(userId, other, same);
        }
        bursts.update(userId, photoIds);
        return mapper.toDetectionDto(detection);
    }

    /** Only this bird. The caller holds the lock of BurstGroups and updates the groups. */
    Detection answer(long userId, long detectionId, ReviewRequest request) {
        // Not found and "not yours" look the same on purpose (see PhotoService.requireOwned).
        Detection detection = detections.findOwned(detectionId, userId).orElseThrow(ApiException::notFoundDetection);
        Photo photo = photos.findById(detection.getPhotoId()).orElseThrow(ApiException::notFoundDetection);

        String shown = request.species() != null ? request.species().trim().toLowerCase(Locale.ROOT)
                : detection.getConfirmedSpecies() != null ? detection.getConfirmedSpecies()
                : detection.isNamedByGroup() ? detection.getGroupSpecies() : PhotoMapper.idOf(detection.getTopLabel());
        detection.setNotSure(false);
        detection.setWrongSpecies(null);
        switch (request.action().toLowerCase(Locale.ROOT)) {
            case "confirm" -> {
                // The page says which name it showed: the order of the guesses may have changed since.
                if (request.species() != null) {
                    correct(detection, request.species());
                } else {
                    setSpecies(detection, bestGuessSpeciesId(detection), ReviewStatus.CONFIRMED);
                }
            }
            case "correct" -> correct(detection, request.species());
            case "reject" -> setSpecies(detection, null, ReviewStatus.REJECTED);
            case "blurry" -> setSpecies(detection, null, ReviewStatus.TOO_BLURRY);
            case "discard" -> setSpecies(detection, null, ReviewStatus.UNRELIABLE);
            case "no" -> {
                setSpecies(detection, null, ReviewStatus.UNREVIEWED);
                detection.setWrongSpecies(shown);
                localGuesses.order(photo, detection);
            }
            case "not_sure" -> {
                setSpecies(detection, null, ReviewStatus.UNREVIEWED);
                detection.setNotSure(true);
                localGuesses.order(photo, detection);
            }
            case "undo" -> {
                setSpecies(detection, null, ReviewStatus.UNREVIEWED);
                localGuesses.order(photo, detection); // the place may have changed since the answer
            }
            default -> throw new ApiException(HttpStatus.BAD_REQUEST,
                    "Unknown action '" + request.action() + "'. Use confirm, correct, no, not_sure, reject, blurry, discard or undo.");
        }
        detection.setReviewedAt(Instant.now());
        detections.save(detection);
        tagSightings.update(photo, detection);
        return detection;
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

    /** What the page showed: the name from the group, else the model's best guess. */
    private String bestGuessSpeciesId(Detection detection) {
        if (detection.isNamedByGroup()) {
            return detection.getGroupSpecies();
        }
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
