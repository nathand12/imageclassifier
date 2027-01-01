package com.example.imageclassifier.controller;

import com.example.imageclassifier.config.AppUserPrincipal;
import com.example.imageclassifier.dto.GroupUndo;
import com.example.imageclassifier.dto.KnownPhotoDto;
import com.example.imageclassifier.dto.KnownPhotosRequest;
import com.example.imageclassifier.dto.LinkRequest;
import com.example.imageclassifier.dto.PageResponse;
import com.example.imageclassifier.dto.PhotoDto;
import com.example.imageclassifier.dto.PhotoGroupDto;
import com.example.imageclassifier.dto.PhotoGroupRequest;
import com.example.imageclassifier.dto.PhotoIdsRequest;
import com.example.imageclassifier.dto.PhotoPlaceRequest;
import com.example.imageclassifier.dto.PhotoSpeciesDto;
import com.example.imageclassifier.dto.PhotoSummaryDto;
import com.example.imageclassifier.dto.UploadBatchDto;
import com.example.imageclassifier.model.Photo;
import com.example.imageclassifier.repository.PhotoSearch;
import com.example.imageclassifier.service.FileStorage;
import com.example.imageclassifier.service.ImageType;
import com.example.imageclassifier.service.LinkedPhotos;
import com.example.imageclassifier.service.PageParams;
import com.example.imageclassifier.service.ModelClient;
import com.example.imageclassifier.service.ModelUnavailableException;
import com.example.imageclassifier.service.PhotoGroups;
import com.example.imageclassifier.service.PhotoMapper;
import com.example.imageclassifier.service.PhotoService;
import com.example.imageclassifier.service.UploadService;
import jakarta.validation.Valid;
import java.time.Instant;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/photos")
public class PhotoController {

    private static final String IMAGE_CACHE = "private, max-age=3600";

    private final UploadService uploads;
    private final PhotoService photos;
    private final PhotoMapper mapper;
    private final FileStorage storage;
    private final PhotoSearch search;
    private final LinkedPhotos links;
    private final PhotoGroups groups;
    private final ModelClient model;

    public PhotoController(UploadService uploads, PhotoService photos, PhotoMapper mapper, FileStorage storage,
                           PhotoSearch search, LinkedPhotos links, PhotoGroups groups, ModelClient model) {
        this.uploads = uploads;
        this.photos = photos;
        this.mapper = mapper;
        this.storage = storage;
        this.search = search;
        this.links = links;
        this.groups = groups;
        this.model = model;
    }

    /** Answers 201 also when the model failed: the photo was saved, its status says FAILED. */
    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    public PhotoDto upload(@AuthenticationPrincipal AppUserPrincipal user,
                           @RequestParam(value = "file", required = false) MultipartFile file,
                           @RequestParam(required = false) String place,
                           @RequestParam(name = "keep_duplicate", defaultValue = "false") boolean keepDuplicate) {
        return mapper.toDto(uploads.upload(user.id(), file, place, keepDuplicate));
    }

    @GetMapping
    public PageResponse<PhotoSummaryDto> list(@AuthenticationPrincipal AppUserPrincipal user,
                                              @RequestParam(required = false) String show,
                                              @RequestParam(required = false) String species,
                                              @RequestParam(required = false) String q,
                                              @RequestParam(required = false) String sort,
                                              @RequestParam(defaultValue = "false") boolean grouped,
                                              @RequestParam(name = "uploaded_from", required = false) Instant from,
                                              @RequestParam(name = "uploaded_to", required = false) Instant to,
                                              @RequestParam(required = false) Integer limit,
                                              @RequestParam(required = false) String cursor,
                                              @RequestParam(required = false) Integer page) {
        return photos.list(user.id(), new PhotoSearch.Filter(show, species, q, sort, grouped, from, to), PageParams.of(limit, cursor, page));
    }

    /** The species on this user's photos, each with its number of photos. */
    @GetMapping("/species")
    public Map<String, List<PhotoSpeciesDto>> species(@AuthenticationPrincipal AppUserPrincipal user) {
        return Map.of("items", search.speciesOf(user.id()));
    }

    /** When this user's photos were uploaded; {@code zone} is the user's time zone. */
    @GetMapping("/uploads")
    public Map<String, List<UploadBatchDto>> uploads(@AuthenticationPrincipal AppUserPrincipal user,
                                                     @RequestParam(defaultValue = "UTC") ZoneId zone) {
        return Map.of("items", search.uploads(user.id(), zone));
    }

    /** Photos per "show" value, a group as one; "birds" is the number of birds that wait for a review. */
    @GetMapping("/counts")
    public Map<String, Long> counts(@AuthenticationPrincipal AppUserPrincipal user) {
        return search.counts(user.id());
    }

    /** How many photos the app may send at once: what the model's computer can take right now. */
    @GetMapping("/limits")
    public Map<String, Integer> limits() {
        try {
            return Map.of("photos_at_once", model.photosAtOnce());
        } catch (ModelUnavailableException e) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "The bird model is not ready yet.");
        }
    }

    @PatchMapping("/{id}")
    public PhotoDto changePlace(@AuthenticationPrincipal AppUserPrincipal user, @PathVariable long id,
                                @RequestBody PhotoPlaceRequest request) {
        return mapper.toDto(photos.changePlace(user.id(), id, request.place()));
    }

    @GetMapping("/{id}")
    public PhotoDto get(@AuthenticationPrincipal AppUserPrincipal user, @PathVariable long id) {
        return mapper.toDto(photos.requireOwned(user.id(), id));
    }

    @GetMapping("/{id}/file")
    public ResponseEntity<Resource> file(@AuthenticationPrincipal AppUserPrincipal user, @PathVariable long id) {
        Photo photo = photos.requireOwned(user.id(), id);
        MediaType type = MediaType.parseMediaType(ImageType.fromStoredPath(photo.getFilePath()).contentType());
        return image(photo.getFilePath(), type);
    }

    @GetMapping("/{id}/thumb")
    public ResponseEntity<Resource> thumb(@AuthenticationPrincipal AppUserPrincipal user, @PathVariable long id) {
        return image(photos.thumbnailPath(user.id(), id), MediaType.IMAGE_JPEG);
    }

    @PostMapping("/{id}/classify")
    public PhotoDto classifyAgain(@AuthenticationPrincipal AppUserPrincipal user, @PathVariable long id) {
        return mapper.toDto(photos.classifyAgain(user.id(), id));
    }

    /** Which of these files the user already has as a photo. */
    @PostMapping("/known")
    public Map<String, List<KnownPhotoDto>> known(@AuthenticationPrincipal AppUserPrincipal user,
                                                  @Valid @RequestBody KnownPhotosRequest request) {
        return Map.of("items", links.known(user.id(), request.sha256()));
    }

    /** The photo stays in the user's folder: the app deletes its own copy and keeps a preview. */
    @PostMapping("/{id}/link")
    public PhotoDto link(@AuthenticationPrincipal AppUserPrincipal user, @PathVariable long id,
                         @Valid @RequestBody LinkRequest request) {
        return mapper.toDto(links.link(user.id(), id, request.sha256()));
    }

    /** Gives the app a full copy of a linked photo again. */
    @PostMapping(value = "/{id}/original", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public PhotoDto unlink(@AuthenticationPrincipal AppUserPrincipal user, @PathVariable long id,
                           @RequestParam(value = "file", required = false) MultipartFile file) {
        return mapper.toDto(links.unlink(user.id(), id, file));
    }

    /** These photos as they are now. */
    @PostMapping("/current")
    public Map<String, List<PhotoDto>> current(@AuthenticationPrincipal AppUserPrincipal user,
                                               @Valid @RequestBody PhotoIdsRequest request) {
        return Map.of("items", groups.current(user.id(), request.photoIds()));
    }

    /** These photos belong together: each bird on them counts once. Answers how to undo it. */
    @PostMapping("/group")
    public GroupUndo group(@AuthenticationPrincipal AppUserPrincipal user, @Valid @RequestBody PhotoGroupRequest request) {
        return groups.group(user.id(), request.photoIds(), request.species(), Boolean.TRUE.equals(request.exact()));
    }

    @PostMapping("/ungroup")
    public GroupUndo ungroup(@AuthenticationPrincipal AppUserPrincipal user, @Valid @RequestBody PhotoGroupRequest request) {
        return groups.ungroup(user.id(), request.photoIds());
    }

    /** With {@code group}, only that one. */
    @GetMapping("/groups")
    public PageResponse<PhotoGroupDto> groups(@AuthenticationPrincipal AppUserPrincipal user,
                                              @RequestParam(required = false) Long group,
                                              @RequestParam(required = false) Integer limit,
                                              @RequestParam(required = false) Integer page) {
        return groups.groups(user.id(), PageParams.of(limit, null, page), group);
    }

    /** Photos that may show the same bird. */
    @GetMapping("/groups/suggested")
    public PageResponse<PhotoGroupDto> suggestedGroups(@AuthenticationPrincipal AppUserPrincipal user,
                                                       @RequestParam(required = false) Integer limit,
                                                       @RequestParam(required = false) Integer page) {
        return groups.suggestions(user.id(), PageParams.of(limit, null, page));
    }

    /** Photos taken just before and after a group. */
    @GetMapping("/groups/{group}/around")
    public Map<String, List<PhotoSummaryDto>> aroundGroup(@AuthenticationPrincipal AppUserPrincipal user, @PathVariable long group) {
        return Map.of("items", groups.around(user.id(), group));
    }

    /** "Keep apart": the app does not suggest or group these together again. */
    @PostMapping("/groups/refuse")
    public GroupUndo refuseGroup(@AuthenticationPrincipal AppUserPrincipal user, @Valid @RequestBody PhotoGroupRequest request) {
        return groups.refuse(user.id(), request.photoIds());
    }

    @PostMapping("/groups/restore")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void restoreGroups(@AuthenticationPrincipal AppUserPrincipal user, @Valid @RequestBody GroupUndo before) {
        groups.restore(user.id(), before);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@AuthenticationPrincipal AppUserPrincipal user, @PathVariable long id) {
        photos.delete(user.id(), id);
    }

    private ResponseEntity<Resource> image(String relativePath, MediaType type) {
        return ResponseEntity.ok()
                .contentType(type)
                .header(HttpHeaders.CACHE_CONTROL, IMAGE_CACHE)
                .body(new FileSystemResource(storage.resolve(relativePath)));
    }
}
