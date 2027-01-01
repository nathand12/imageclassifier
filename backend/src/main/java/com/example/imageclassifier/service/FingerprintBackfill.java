package com.example.imageclassifier.service;

import com.example.imageclassifier.config.AppProperties;
import com.example.imageclassifier.dto.BoxDto;
import com.example.imageclassifier.model.Detection;
import com.example.imageclassifier.model.Photo;
import com.example.imageclassifier.repository.DetectionRepository;
import com.example.imageclassifier.repository.PhotoRepository;
import java.time.Duration;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/**
 * Asks the model for the fingerprints of birds that were found before the app kept them, and groups
 * their photos. It runs beside the app after the start and does nothing once every bird has one.
 */
@Component
public class FingerprintBackfill {

    private static final Logger log = LoggerFactory.getLogger(FingerprintBackfill.class);
    private static final int ROUNDS = 60;
    private static final Duration PAUSE = Duration.ofSeconds(30); // the model takes a while to load

    private final DetectionRepository detections;
    private final PhotoRepository photos;
    private final FileStorage storage;
    private final ModelClient model;
    private final BurstGroups bursts;
    private final boolean wanted;

    public FingerprintBackfill(DetectionRepository detections, PhotoRepository photos, FileStorage storage, ModelClient model,
                               BurstGroups bursts, AppProperties properties) {
        this.detections = detections;
        this.photos = photos;
        this.storage = storage;
        this.model = model;
        this.bursts = bursts;
        this.wanted = properties.bursts().backfill();
    }

    @EventListener(ApplicationReadyEvent.class)
    public void start() {
        if (wanted) {
            Thread.ofVirtual().name("fingerprints").start(this::untilDone);
        }
    }

    private void untilDone() {
        try {
            for (int round = 0; round < ROUNDS && !fillAll(); round++) {
                Thread.sleep(PAUSE);
            }
            bursts.updateAll();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } catch (RuntimeException e) {
            log.error("Comparing older photos stopped; it goes on at the next start", e);
        }
    }

    /** Answers false when the model did not answer for a photo, so it is worth trying again. */
    public boolean fillAll() {
        List<Long> waiting = detections.photosWithoutFingerprint();
        int failed = 0;
        for (Long id : waiting) {
            Photo photo = photos.findById(id).orElse(null);
            if (photo == null) {
                continue;
            }
            try {
                fill(photo);
                bursts.updateQuietly(photo.getUserId(), List.of(id));
            } catch (ModelUnavailableException e) {
                if (++failed == 3) {
                    log.info("The model does not answer yet: {} photos wait to be compared", waiting.size());
                    return false;
                }
            }
        }
        if (!waiting.isEmpty()) {
            log.info("Compared the birds of {} older photos, {} failed", waiting.size() - failed, failed);
        }
        return failed == 0;
    }

    private void fill(Photo photo) {
        List<Detection> birds = detections.findByPhotoIdInOrderByIdAsc(List.of(photo.getId()));
        if (!photo.isLinked()) {
            if (!storage.exists(photo.getFilePath())) {
                log.warn("Photo {} has no file on disk", photo.getId());
                return;
            }
            save(birds, model.fingerprints(storage.read(photo.getFilePath()), birds.stream().map(FingerprintBackfill::boxOf).toList()));
            return;
        }
        // Of a linked photo the app has a small preview, but each bird was cut from the original.
        for (Detection bird : birds) {
            if (storage.exists(bird.getCropPath())) {
                byte[] cut = storage.read(bird.getCropPath());
                BoxDto area = BirdCropper.area(boxOf(bird), photo.getWidth(), photo.getHeight());
                save(List.of(bird), model.fingerprints(cut, List.of(inCut(boxOf(bird), area, ImageSizeReader.read(cut)))));
            }
        }
    }

    /** Where the bird is on its own cut, which may be smaller than that part of the photo. */
    static BoxDto inCut(BoxDto bird, BoxDto area, int[] cutSize) {
        double x = (double) cutSize[0] / (area.x2() - area.x1());
        double y = (double) cutSize[1] / (area.y2() - area.y1());
        return new BoxDto((int) Math.round((bird.x1() - area.x1()) * x), (int) Math.round((bird.y1() - area.y1()) * y),
                (int) Math.round((bird.x2() - area.x1()) * x), (int) Math.round((bird.y2() - area.y1()) * y));
    }

    private void save(List<Detection> birds, List<byte[]> fingerprints) {
        for (int i = 0; i < birds.size(); i++) {
            detections.updateFingerprint(birds.get(i).getId(), fingerprints.get(i));
        }
    }

    private static BoxDto boxOf(Detection bird) {
        return new BoxDto(bird.getBoxX1(), bird.getBoxY1(), bird.getBoxX2(), bird.getBoxY2());
    }
}
