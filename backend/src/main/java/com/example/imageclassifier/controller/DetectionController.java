package com.example.imageclassifier.controller;

import com.example.imageclassifier.config.AppUserPrincipal;
import com.example.imageclassifier.dto.DetectionDto;
import com.example.imageclassifier.dto.ReviewRequest;
import com.example.imageclassifier.service.ReviewService;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/detections")
public class DetectionController {

    private final ReviewService reviews;

    public DetectionController(ReviewService reviews) {
        this.reviews = reviews;
    }

    @PatchMapping("/{id}")
    public DetectionDto review(@AuthenticationPrincipal AppUserPrincipal user, @PathVariable long id,
                               @Valid @RequestBody ReviewRequest request) {
        return reviews.review(user.id(), id, request);
    }
}
