package com.example.imageclassifier.service;

import com.example.imageclassifier.controller.ApiException;
import com.example.imageclassifier.dto.PageResponse;
import com.example.imageclassifier.dto.PhotoSummaryDto;
import com.example.imageclassifier.model.Detection;
import com.example.imageclassifier.model.Photo;
import com.example.imageclassifier.model.PhotoStatus;
import com.example.imageclassifier.model.Place;
import com.example.imageclassifier.model.ReviewStatus;
import com.example.imageclassifier.repository.DetectionRepository;
import com.example.imageclassifier.repository.PhotoRepository;
import com.example.imageclassifier.repository.PhotoSearch;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

/** Reading, listing, deleting and re-classifying a user's photos. */
@Service
public class PhotoService {

    private final PhotoRepository photos;
    private final DetectionRepository detections;
    private final PhotoSearch search;
    private final Places places;
    private final PhotoMapper mapper;
    private final FileStorage storage;
    private final ExifReader exifReader;
    private final ThumbnailMaker thumbnailMaker;
    private final ClassificationService classification;
    private final BurstGroups bursts;
    private final LocalGuesses localGuesses;

    public PhotoService(PhotoRepository photos, DetectionRepository detections, PhotoSearch search, Places places, PhotoMapper mapper, FileStorage storage, ExifReader exifReader,
                        ThumbnailMaker thumbnailMaker, ClassificationService classification, BurstGroups bursts,
                        LocalGuesses localGuesses) {
        this.photos = photos;
        this.detections = detections;
        this.search = search;
        this.places = places;
        this.mapper = mapper;
        this.storage = storage;
        this.exifReader = exifReader;
        this.thumbnailMaker = thumbnailMaker;
        this.classification = classification;
        this.bursts = bursts;
        this.localGuesses = localGuesses;
    }

    /**
     * The photo, but only if it belongs to this user. Somebody else's photo gets the same 404
     * as a photo that does not exist: a 403 would tell a stranger that the id is in use.
     */
    public Photo requireOwned(long userId, long photoId) {
        return photos.findByIdAndUserId(photoId, userId).orElseThrow(ApiException::notFoundPhoto);
    }

    public PageResponse<PhotoSummaryDto> list(long userId, PhotoSearch.Filter wanted, PageParams params) {
        PhotoSearch.Filter filter = new PhotoSearch.Filter(orDefault(wanted.show(), "all"),
                orDefault(wanted.species(), ""), orDefault(wanted.q(), ""), orDefault(wanted.sort(), "uploaded"), wanted.grouped(), wanted.from(), wanted.to());
        if (!PhotoSearch.knowsShow(filter.show())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Unknown show value '" + filter.show() + "'. Use all, review, spotted or nobird.");
        }
        if (!PhotoSearch.knowsSort(filter.sort())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Unknown sort value '" + filter.sort() + "'. Use uploaded, newest, oldest or place.");
        }
        List<Long> ids = search.ids(userId, filter, params.limit(), params.offset());
        Map<Long, Photo> found = photos.findAllById(ids).stream().collect(Collectors.toMap(Photo::getId, photo -> photo));
        List<Photo> page = ids.stream().map(found::get).filter(Objects::nonNull).toList();
        long total = search.count(userId, filter);
        return new PageResponse<>(filter.grouped() ? mapper.toCards(page) : mapper.toSummaries(page), total, params.nextCursor(total));
    }

    private static String orDefault(String value, String fallback) {
        return value == null || value.isBlank() ? fallback : value.trim();
    }

    /**
     * Changes where the photo was taken. The place helps the model, so it looks again, unless the
     * user already reviewed a bird on this photo: a review is never thrown away. Of a linked photo
     * there is only a preview here, which is too small for the model.
     */
    public Photo changePlace(long userId, long photoId, String placeName) {
        Photo photo = requireOwned(userId, photoId);
        setPlace(photo, placeName == null || placeName.isBlank() ? null : requirePlace(placeName));
        photo = photos.save(photo);
        boolean reviewed = detections.existsByPhotoIdAndReviewStatusNot(photoId, ReviewStatus.UNREVIEWED);
        if (photo.getStatus() == PhotoStatus.CLASSIFIED && !reviewed && !photo.isLinked()) {
            photo = classification.classifyAtNewPlace(photo);
        }
        localGuesses.update(photo); // for the birds that the model did not look at again
        return photo;
    }

    public Place requirePlace(String name) {
        return places.byName(name).orElseThrow(() ->
                new ApiException(HttpStatus.BAD_REQUEST, "We don't know that place. Choose one from the list."));
    }

    static void setPlace(Photo photo, Place place) {
        photo.setPlace(place == null ? null : place.name());
        photo.setLatitude(place == null ? null : place.latitude());
        photo.setLongitude(place == null ? null : place.longitude());
    }

    /** Deletes the photo and the app's files, never a file in the user's own folder. Its detections and their sightings go with it (database cascade). */
    public void delete(long userId, long photoId) {
        Photo photo = requireOwned(userId, photoId);
        List<Detection> birds = detections.findByPhotoIdInOrderByIdAsc(List.of(photoId));
        // Another photo may have had its name from this one.
        List<Long> group = photos.sameGroup(photoId);
        photos.delete(photo);
        if (!group.isEmpty()) {
            bursts.updateQuietly(userId, group);
        }
        birds.forEach(bird -> storage.deleteQuietly(bird.getCropPath()));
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
            String old = photo.getThumbPath() == null ? "" : photo.getThumbPath();
            if (photos.updateThumbPath(photoId, old, thumbPath) == 0) {
                storage.deleteQuietly(thumbPath); // two pages asked at once, and the other one won
                return requireOwned(userId, photoId).getThumbPath();
            }
            return thumbPath;
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

}
