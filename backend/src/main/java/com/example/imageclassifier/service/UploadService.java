package com.example.imageclassifier.service;

import com.example.imageclassifier.controller.ApiException;
import com.example.imageclassifier.model.Photo;
import com.example.imageclassifier.model.PhotoStatus;
import com.example.imageclassifier.repository.PhotoRepository;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.time.Instant;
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

    public UploadService(FileStorage storage, ExifReader exifReader, PhotoRepository photos,
                         ClassificationService classification) {
        this.storage = storage;
        this.exifReader = exifReader;
        this.photos = photos;
        this.classification = classification;
    }

    public Photo upload(long userId, MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Send the photo in a form part named 'file'.");
        }
        if (file.getSize() > MAX_BYTES) {
            throw new ApiException(HttpStatus.CONTENT_TOO_LARGE, "That file is larger than 20 MB.");
        }
        byte[] bytes;
        try {
            bytes = file.getBytes();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        // The type comes from the file's first bytes. The name and the declared content type can lie.
        ImageType type = ImageType.sniff(bytes).orElseThrow(() ->
                new ApiException(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "Only JPEG and PNG photos can be identified."));

        ExifInfo exif = exifReader.read(bytes);

        // The photo is saved BEFORE the model is asked, so a model failure never loses it.
        Photo photo = new Photo();
        photo.setUserId(userId);
        photo.setOriginalName(cleanName(file.getOriginalFilename()));
        photo.setFilePath(storage.save(userId, bytes, "." + type.extension()));
        photo.setTakenAt(exif.takenAt());
        photo.setCamera(exif.camera());
        photo.setUploadedAt(Instant.now());
        photo.setStatus(PhotoStatus.PENDING);
        photo = photos.save(photo);

        // Always returns the photo: when the model fails it is FAILED, not an error. That is why
        // the upload answers 201 even then (the photo exists and can be classified again).
        return classification.classify(photo);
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
