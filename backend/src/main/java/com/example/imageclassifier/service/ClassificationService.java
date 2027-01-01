package com.example.imageclassifier.service;

import com.example.imageclassifier.dto.BoxDto;
import com.example.imageclassifier.dto.ClassifyResponse;
import com.example.imageclassifier.model.Detection;
import com.example.imageclassifier.model.Photo;
import com.example.imageclassifier.model.PhotoStatus;
import com.example.imageclassifier.model.Place;
import com.example.imageclassifier.repository.DetectionRepository;
import com.example.imageclassifier.repository.PhotoRepository;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.json.JsonMapper;

/**
 * Sends a saved photo to the model and stores the answer.
 *
 * This class is deliberately NOT one big transaction: the model can take a minute, and we
 * must not hold a database connection while waiting. The two database writes (the result,
 * or the failure) each run in their own short transaction.
 */
@Service
public class ClassificationService {

    private static final Logger log = LoggerFactory.getLogger(ClassificationService.class);

    private final ModelClient modelClient;
    private final FileStorage storage;
    private final ExifReader exifReader;
    private final PhotoRepository photos;
    private final DetectionRepository detections;
    private final TagSightings tagSightings;
    private final BurstGroups bursts;
    private final LocalGuesses localGuesses;
    private final TransactionTemplate transaction;
    private final JsonMapper json;

    public ClassificationService(ModelClient modelClient, FileStorage storage, ExifReader exifReader,
                                 PhotoRepository photos, DetectionRepository detections,
                                 TagSightings tagSightings, BurstGroups bursts, LocalGuesses localGuesses,
                                 TransactionTemplate transaction, JsonMapper json) {
        this.modelClient = modelClient;
        this.storage = storage;
        this.exifReader = exifReader;
        this.photos = photos;
        this.detections = detections;
        this.tagSightings = tagSightings;
        this.bursts = bursts;
        this.localGuesses = localGuesses;
        this.transaction = transaction;
        this.json = json;
    }

    /**
     * Classifies the photo and returns it as saved. If the model fails in ANY way, the photo
     * is marked FAILED and returned normally: the upload still succeeds and the user can
     * press "classify again" later.
     */
    public Photo classify(Photo photo) {
        byte[] bytes = storage.read(photo.getFilePath());
        try {
            ClassifyResponse answer = modelClient.classify(bytes, photo.getOriginalName(), placeOf(photo), shotOf(photo));
            if (Boolean.TRUE.equals(answer.repeated())) {
                log.info("Photo {} is basically the same picture as one just before: not identified again", photo.getId());
            }
            transaction.executeWithoutResult(status -> saveResult(photo.getId(), answer));
            return grouped(photo);
        } catch (RuntimeException | LinkageError e) {
            log.warn("Classifying photo {} failed: {}", photo.getId(), e.toString());
            return transaction.execute(status -> markFailed(photo.getId(), bytes));
        }
    }

    /**
     * Asks the model again because the place changed, and replaces the birds it found before.
     * The caller makes sure nobody has reviewed them. If the model fails the old answer stays.
     */
    public Photo classifyAtNewPlace(Photo photo) {
        try {
            ClassifyResponse answer = modelClient.classify(storage.read(photo.getFilePath()), photo.getOriginalName(), placeOf(photo), null);
            transaction.executeWithoutResult(status -> {
                detections.deleteByPhotoId(photo.getId()); // their sightings go too (database cascade)
                saveResult(photo.getId(), answer);
            });
            return grouped(photo);
        } catch (RuntimeException e) {
            log.warn("Classifying photo {} at its new place failed: {}", photo.getId(), e.toString());
            return photo;
        }
    }

    private static Place placeOf(Photo photo) {
        return photo.getLatitude() == null ? null
                : new Place(photo.getPlace(), photo.getLatitude(), photo.getLongitude());
    }

    /** Without a camera date nothing says which photos were taken one after the other. */
    private static ModelClient.Shot shotOf(Photo photo) {
        return photo.getTakenAt() == null ? null
                : new ModelClient.Shot(photo.getUserId() + "/" + photo.getCamera(), photo.getTakenAt());
    }

    /** Compares the photo with the ones taken around it, and answers it as it is then. */
    private Photo grouped(Photo photo) {
        bursts.updateQuietly(photo.getUserId(), List.of(photo.getId()));
        return photos.findById(photo.getId()).orElseThrow();
    }

    private void saveResult(long photoId, ClassifyResponse answer) {
        Photo photo = photos.findById(photoId).orElseThrow();
        List<ClassifyResponse.Bird> birds = answer.birds().stream()
                .filter(bird -> bird.top() != null && !bird.top().isEmpty()).toList();
        // The model's size is already rotated by the orientation note, like the boxes.
        photo.setWidth(answer.image().width());
        photo.setHeight(answer.image().height());
        photo.setModelVersion(answer.modelVersion());
        photo.setStatus(PhotoStatus.CLASSIFIED);
        photo = photos.save(photo);
        List<Detection> found = birds.stream().map(bird -> toDetection(photoId, bird)).toList();
        for (Detection bird : found) {
            localGuesses.order(photo, bird);
        }
        List<Detection> saved = detections.saveAllAndFlush(found);
        for (int i = 0; i < saved.size(); i++) {
            detections.updateFingerprint(saved.get(i).getId(), birds.get(i).fingerprint());
            tagSightings.update(photo, saved.get(i)); // a bird the model is sure about counts as seen
        }
    }

    private Detection toDetection(long photoId, ClassifyResponse.Bird bird) {
        BoxDto box = bird.box();
        ClassifyResponse.Guess best = bird.top().get(0);
        Detection d = new Detection();
        d.setPhotoId(photoId);
        d.setBoxX1(box.x1());
        d.setBoxY1(box.y1());
        d.setBoxX2(box.x2());
        d.setBoxY2(box.y2());
        d.setDetectorConfidence(bird.detectorConfidence());
        d.setNeedsReview(bird.needsReview());
        d.setTopLabel(best.label());
        d.setTopConfidence(best.confidence());
        d.setTopK(json.writeValueAsString(bird.top()));
        return d;
    }

    private Photo markFailed(long photoId, byte[] bytes) {
        Photo photo = photos.findById(photoId).orElseThrow();
        photo.setStatus(PhotoStatus.FAILED);
        photo.setModelVersion(null);
        // Without the model's answer we measure the photo ourselves. Because the model
        // would have rotated it, swap width and height for the rotated orientations.
        int[] size = ImageSizeReader.read(bytes);
        if (size != null) {
            boolean swap = exifReader.read(bytes).swapsWidthAndHeight();
            photo.setWidth(swap ? size[1] : size[0]);
            photo.setHeight(swap ? size[0] : size[1]);
        }
        return photos.save(photo);
    }
}
