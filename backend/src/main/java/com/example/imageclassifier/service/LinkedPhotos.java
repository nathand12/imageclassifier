package com.example.imageclassifier.service;

import com.example.imageclassifier.controller.ApiException;
import com.example.imageclassifier.dto.BoxDto;
import com.example.imageclassifier.dto.KnownPhotoDto;
import com.example.imageclassifier.model.Detection;
import com.example.imageclassifier.model.Photo;
import com.example.imageclassifier.model.PhotoStatus;
import com.example.imageclassifier.repository.DetectionRepository;
import com.example.imageclassifier.repository.PhotoRepository;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Stream;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.multipart.MultipartFile;

/**
 * Photos that stay in a folder on the user's computer. Only the desktop app can read that folder,
 * so the app keeps what every page needs: a preview, a thumbnail and a sharp cut of each bird.
 */
@Service
public class LinkedPhotos {

    private final PhotoRepository photos;
    private final DetectionRepository detections;
    private final PhotoService photoService;
    private final FileStorage storage;
    private final ExifReader exifReader;
    private final BirdCropper cropper;
    private final TransactionTemplate transaction;

    public LinkedPhotos(PhotoRepository photos, DetectionRepository detections, PhotoService photoService, FileStorage storage,
                        ExifReader exifReader, BirdCropper cropper, TransactionTemplate transaction) {
        this.photos = photos;
        this.detections = detections;
        this.photoService = photoService;
        this.storage = storage;
        this.exifReader = exifReader;
        this.cropper = cropper;
        this.transaction = transaction;
    }

    public List<KnownPhotoDto> known(long userId, List<String> hashes) {
        return hashes.isEmpty() ? List.of() : photos.findByUserIdAndContentSha256InOrderByIdAsc(userId, hashes).stream()
                .map(photo -> new KnownPhotoDto(photo.getContentSha256(), photo.getId(), photo.isLinked())).toList();
    }

    /**
     * Replaces the app's full copy with a preview, because the user has the same file. The copy is
     * deleted last, and only when its own content has the hash that the user's file has.
     */
    public Photo link(long userId, long photoId, String hash) {
        Photo photo = photoService.requireOwned(userId, photoId);
        if (!hash.equalsIgnoreCase(photo.getContentSha256())) {
            throw new ApiException(HttpStatus.CONFLICT, "That is not the same photo.");
        }
        if (photo.isLinked()) {
            return photo;
        }
        if (photo.getStatus() != PhotoStatus.CLASSIFIED) {
            throw new ApiException(HttpStatus.CONFLICT, "This photo has not been identified yet."); // the model still needs it
        }
        String copy = photo.getFilePath();
        byte[] original = storage.read(copy);
        if (!hash.equalsIgnoreCase(FileStorage.sha256(original))) {
            throw new ApiException(HttpStatus.CONFLICT, "The app's copy of this photo is different.");
        }

        List<String> made = new ArrayList<>();
        try {
            photoService.thumbnailPath(userId, photoId);
            int orientation = exifReader.read(original).orientation();
            Map<Long, String> crops = new HashMap<>();
            for (Detection bird : detections.findByPhotoIdInOrderByIdAsc(List.of(photoId))) {
                BoxDto box = new BoxDto(bird.getBoxX1(), bird.getBoxY1(), bird.getBoxX2(), bird.getBoxY2());
                byte[] crop = cropper.cut(original, orientation, BirdCropper.area(box, photo.getWidth(), photo.getHeight()),
                        photo.getWidth(), photo.getHeight());
                crops.put(bird.getId(), keep(made, userId, crop, "-bird.jpg"));
            }
            String preview = keep(made, userId, cropper.preview(original, orientation), "-preview.jpg");
            Photo linked = transaction.execute(status -> {
                crops.forEach(detections::updateCropPath);
                photos.updateFile(photoId, preview, true);
                return photos.findById(photoId).orElseThrow();
            });
            storage.deleteQuietly(copy);
            return linked;
        } catch (IOException e) {
            made.forEach(storage::deleteQuietly);
            throw new UncheckedIOException(e);
        } catch (RuntimeException e) {
            made.forEach(storage::deleteQuietly);
            throw e;
        }
    }

    private String keep(List<String> made, long userId, byte[] bytes, String suffix) {
        String path = storage.save(userId, bytes, suffix);
        made.add(path);
        return path;
    }

    /** The way back: the app gets a full copy again, for example because the model has to look again. */
    public Photo unlink(long userId, long photoId, MultipartFile file) {
        Photo photo = photoService.requireOwned(userId, photoId);
        if (!photo.isLinked()) {
            return photo;
        }
        byte[] original = UploadService.bytesOf(file);
        if (!FileStorage.sha256(original).equals(photo.getContentSha256())) {
            throw new ApiException(HttpStatus.CONFLICT, "That is not the same photo.");
        }
        String extension = ImageType.sniff(original).orElseThrow().extension();
        String copy = storage.save(userId, original, "." + extension);
        List<Detection> birds = detections.findByPhotoIdInOrderByIdAsc(List.of(photoId));
        Photo full = transaction.execute(status -> {
            birds.forEach(bird -> detections.updateCropPath(bird.getId(), null));
            photos.updateFile(photoId, copy, false);
            return photos.findById(photoId).orElseThrow();
        });
        Stream.concat(Stream.of(photo.getFilePath()), birds.stream().map(Detection::getCropPath))
                .filter(Objects::nonNull).forEach(storage::deleteQuietly);
        return full;
    }
}
