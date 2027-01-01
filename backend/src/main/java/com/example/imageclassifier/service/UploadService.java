package com.example.imageclassifier.service;

import com.example.imageclassifier.controller.ApiException;
import com.example.imageclassifier.model.Photo;
import com.example.imageclassifier.model.PhotoStatus;
import com.example.imageclassifier.model.Place;
import com.example.imageclassifier.repository.PhotoRepository;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.Locale;
import java.util.Optional;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

/** Checks an uploaded file, keeps it, and asks the model about it. */
@Service
public class UploadService {

    public static final long MAX_BYTES = 20L * 1024 * 1024;

    private final FileStorage storage;
    private final ExifReader exifReader;
    private final PhotoRepository photos;
    private final ClassificationService classification;
    private final Places places;
    private final PhotoService photoService;

    public UploadService(FileStorage storage, ExifReader exifReader, PhotoRepository photos,
                         ClassificationService classification, Places places, PhotoService photoService) {
        this.storage = storage;
        this.exifReader = exifReader;
        this.photos = photos;
        this.classification = classification;
        this.places = places;
        this.photoService = photoService;
    }

    /**
     * @param placeName     where it was taken, from the list of places, or null; the photo's own GPS note wins
     * @param keepDuplicate save the photo even when the user already has exactly this file
     */
    public Photo upload(long userId, MultipartFile file, String placeName, boolean keepDuplicate) {
        byte[] bytes = bytesOf(file);
        // The type comes from the file's first bytes. The name and the declared content type can lie.
        ImageType type = ImageType.sniff(bytes).orElseThrow(() ->
                new ApiException(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "Only JPEG and PNG photos can be identified."));

        String hash = FileStorage.sha256(bytes);
        if (!keepDuplicate) {
            photos.findFirstByUserIdAndContentSha256OrderByIdDesc(userId, hash).ifPresent(existing -> {
                throw ApiException.duplicatePhoto(existing.getId());
            });
        }

        ExifInfo exif = exifReader.read(bytes);
        String name = cleanName(file.getOriginalFilename());
        if (!keepDuplicate) {
            otherVersion(userId, name, exif.takenAt()).ifPresent(existing -> {
                throw ApiException.duplicatePhoto(existing.getId());
            });
        }
        Place place = exif.latitude() != null ? places.describe(exif.latitude(), exif.longitude())
                : placeName == null || placeName.isBlank() ? null : photoService.requirePlace(placeName);

        // The photo is saved BEFORE the model is asked, so a model failure never loses it.
        Photo photo = new Photo();
        photo.setUserId(userId);
        photo.setOriginalName(name);
        photo.setFilePath(storage.save(userId, bytes, "." + type.extension()));
        photo.setTakenAt(exif.takenAt());
        photo.setCamera(exif.camera());
        photo.setContentSha256(hash);
        PhotoService.setPlace(photo, place);
        photo.setUploadedAt(Instant.now());
        photo.setStatus(PhotoStatus.PENDING);
        photo = photos.save(photo);

        // Always returns the photo: when the model fails it is FAILED, not an error. That is why
        // the upload answers 201 even then (the photo exists and can be classified again).
        return classification.classify(photo);
    }

    /**
     * The same shot from the other file of a RAW + JPEG pair. (Of a raw photo we get the picture inside
     * it, under the raw file's name.) The pictures differ, but the number and the second are the same.
     */
    private Optional<Photo> otherVersion(long userId, String name, LocalDateTime takenAt) {
        if (takenAt == null) {
            return Optional.empty(); // the number alone starts again after 9999 photos
        }
        return photos.findByUserIdAndTakenAt(userId, takenAt).stream()
                .filter(photo -> isRaw(photo.getOriginalName()) != isRaw(name)
                        && withoutExtension(photo.getOriginalName()).equalsIgnoreCase(withoutExtension(name)))
                .findFirst();
    }

    private static boolean isRaw(String name) {
        return name != null && name.toLowerCase(Locale.ROOT).endsWith(".raf");
    }

    private static String withoutExtension(String name) {
        int dot = name == null ? -1 : name.lastIndexOf('.');
        return dot < 0 ? String.valueOf(name) : name.substring(0, dot);
    }

    static byte[] bytesOf(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Send the photo in a form part named 'file'.");
        }
        if (file.getSize() > MAX_BYTES) {
            throw new ApiException(HttpStatus.CONTENT_TOO_LARGE, "That file is larger than 20 MB.");
        }
        try {
            return file.getBytes();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    // Only the name is kept (some browsers send a path), and never used as a file name on disk.
    private static String cleanName(String name) {
        if (name == null || name.isBlank()) {
            return "photo";
        }
        String justName = name.substring(Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\')) + 1);
        return justName.length() > 255 ? justName.substring(0, 255) : justName;
    }
}
