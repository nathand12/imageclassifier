package com.example.imageclassifier.service;

import com.example.imageclassifier.controller.ApiException;
import com.example.imageclassifier.dto.PageResponse;
import com.example.imageclassifier.dto.PhotoSummaryDto;
import com.example.imageclassifier.model.Photo;
import com.example.imageclassifier.model.PhotoStatus;
import com.example.imageclassifier.repository.PhotoRepository;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.Set;
import org.springframework.data.domain.Page;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

/** Reading, listing, deleting and re-classifying a user's photos. */
@Service
public class PhotoService {

    private static final Set<String> SHOW_VALUES = Set.of("all", "review", "spotted", "nobird");

    private final PhotoRepository photos;
    private final PhotoMapper mapper;
    private final FileStorage storage;
    private final ExifReader exifReader;
    private final ThumbnailMaker thumbnailMaker;
    private final ClassificationService classification;

    public PhotoService(PhotoRepository photos, PhotoMapper mapper, FileStorage storage, ExifReader exifReader,
                        ThumbnailMaker thumbnailMaker, ClassificationService classification) {
        this.photos = photos;
        this.mapper = mapper;
        this.storage = storage;
        this.exifReader = exifReader;
        this.thumbnailMaker = thumbnailMaker;
        this.classification = classification;
    }

    /**
     * The photo, but only if it belongs to this user. Somebody else's photo gets the same 404
     * as a photo that does not exist: a 403 would tell a stranger that the id is in use.
     */
    public Photo requireOwned(long userId, long photoId) {
        return photos.findByIdAndUserId(photoId, userId).orElseThrow(ApiException::notFoundPhoto);
    }

    public PageResponse<PhotoSummaryDto> list(long userId, String show, String species, PageParams params) {
        String checkedShow = show == null || show.isBlank() ? "all" : show;
        if (!SHOW_VALUES.contains(checkedShow)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Unknown show value '" + show + "'. Use all, review, spotted or nobird.");
        }
        Page<Photo> page = photos.search(userId, checkedShow, species == null ? "" : species.trim(),
                new OffsetPageable(params.offset(), params.limit()));
        return new PageResponse<>(mapper.toSummaries(page.getContent()), page.getTotalElements(),
                params.nextCursor(page.getTotalElements()));
    }

    /** Deletes the photo and its files. Its detections and their sightings go with it (database cascade). */
    public void delete(long userId, long photoId) {
        Photo photo = requireOwned(userId, photoId);
        photos.delete(photo);
        storage.deleteQuietly(photo.getFilePath());
        storage.deleteQuietly(photo.getThumbPath());
    }

    /** Tries the model again on a FAILED photo. */
    public Photo classifyAgain(long userId, long photoId) {
        Photo photo = requireOwned(userId, photoId);
        if (photo.getStatus() != PhotoStatus.FAILED) {
            throw new ApiException(HttpStatus.CONFLICT, "This photo has already been identified.");
        }
        return classification.classify(photo);
    }

    /** The cached thumbnail's relative path; it is made on the first request. */
    public String thumbnailPath(long userId, long photoId) {
        Photo photo = requireOwned(userId, photoId);
        if (storage.exists(photo.getThumbPath())) {
            return photo.getThumbPath();
        }
        try {
            byte[] original = storage.read(photo.getFilePath());
            int orientation = exifReader.read(original).orientation();
            byte[] thumb = thumbnailMaker.make(original, orientation);
            String thumbPath = storage.save(userId, thumb, "-thumb.jpg");
            photos.updateThumbPath(photoId, thumbPath);
            return thumbPath;
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

}
