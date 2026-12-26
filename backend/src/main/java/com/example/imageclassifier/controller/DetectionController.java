package com.example.imageclassifier.controller;

import com.example.imageclassifier.config.AppUserPrincipal;
import com.example.imageclassifier.dto.DetectionDto;
import com.example.imageclassifier.dto.PageResponse;
import com.example.imageclassifier.dto.ReviewItemDto;
import com.example.imageclassifier.dto.ReviewRequest;
import com.example.imageclassifier.service.ReviewService;
import jakarta.validation.Valid;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/detections")
public class DetectionController {

    private static final int MAX_WAITING = 500;

    private final ReviewService reviews;

    public DetectionController(ReviewService reviews) {
        this.reviews = reviews;
    }

    @GetMapping("/waiting")
    public PageResponse<ReviewItemDto> waiting(@AuthenticationPrincipal AppUserPrincipal user,
                                               @RequestParam(defaultValue = "100") int limit) {
        return reviews.waiting(user.id(), Math.clamp(limit, 1, MAX_WAITING));
    }

    /** The bird with its surroundings, cut from the original photo. */
    @GetMapping(value = "/{id}/crop", produces = MediaType.IMAGE_JPEG_VALUE)
    public ResponseEntity<byte[]> crop(@AuthenticationPrincipal AppUserPrincipal user, @PathVariable long id) {
        return ResponseEntity.ok().header(HttpHeaders.CACHE_CONTROL, "private, max-age=3600").body(reviews.crop(user.id(), id));
    }

    @PatchMapping("/{id}")
    public DetectionDto review(@AuthenticationPrincipal AppUserPrincipal user, @PathVariable long id,
                               @Valid @RequestBody ReviewRequest request) {
        return reviews.review(user.id(), id, request);
    }
}
