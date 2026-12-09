package com.example.imageclassifier.controller;

import com.example.imageclassifier.config.AppUserPrincipal;
import com.example.imageclassifier.dto.PageResponse;
import com.example.imageclassifier.dto.PhotoDto;
import com.example.imageclassifier.dto.PhotoSummaryDto;
import com.example.imageclassifier.model.Photo;
import com.example.imageclassifier.service.FileStorage;
import com.example.imageclassifier.service.ImageType;
import com.example.imageclassifier.service.PageParams;
import com.example.imageclassifier.service.PhotoMapper;
import com.example.imageclassifier.service.PhotoService;
import com.example.imageclassifier.service.UploadService;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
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

    public PhotoController(UploadService uploads, PhotoService photos, PhotoMapper mapper, FileStorage storage) {
        this.uploads = uploads;
        this.photos = photos;
        this.mapper = mapper;
        this.storage = storage;
    }

    /** Answers 201 also when the model failed: the photo was saved, its status says FAILED. */
    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    public PhotoDto upload(@AuthenticationPrincipal AppUserPrincipal user,
                           @RequestParam(value = "file", required = false) MultipartFile file) {
        return mapper.toDto(uploads.upload(user.id(), file));
    }

    @GetMapping
    public PageResponse<PhotoSummaryDto> list(@AuthenticationPrincipal AppUserPrincipal user,
                                              @RequestParam(required = false) String show,
                                              @RequestParam(required = false) String species,
                                              @RequestParam(required = false) Integer limit,
                                              @RequestParam(required = false) String cursor) {
        return photos.list(user.id(), show, species, PageParams.of(limit, cursor));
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
