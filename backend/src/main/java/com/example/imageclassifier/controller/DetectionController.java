package com.example.imageclassifier.controller;

import com.example.imageclassifier.config.AppUserPrincipal;
import com.example.imageclassifier.dto.DetectionDto;
import com.example.imageclassifier.dto.PageResponse;
import com.example.imageclassifier.dto.ReviewDayDto;
import com.example.imageclassifier.dto.ReviewItemDto;
import com.example.imageclassifier.dto.ReviewRequest;
import com.example.imageclassifier.repository.ReviewLists;
import com.example.imageclassifier.service.ReviewService;
import jakarta.validation.Valid;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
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

    /**
     * One list of the review page (see ReviewLists). With {@code day}, only birds on photos identified that
     * day; {@code zone} is the user's time zone.
     */
    @GetMapping("/waiting")
    public PageResponse<ReviewItemDto> waiting(@AuthenticationPrincipal AppUserPrincipal user,
                                               @RequestParam(defaultValue = "100") int limit,
                                               @RequestParam(defaultValue = ReviewLists.TO_REVIEW) String list,
                                               @RequestParam(required = false) LocalDate day,
                                               @RequestParam(defaultValue = "UTC") ZoneId zone) {
        return reviews.birds(user.id(), list, day, zone, Math.clamp(limit, 1, MAX_WAITING));
    }

    @GetMapping("/waiting/days")
    public Map<String, List<ReviewDayDto>> waitingDays(@AuthenticationPrincipal AppUserPrincipal user,
                                                       @RequestParam(defaultValue = "UTC") ZoneId zone) {
        return Map.of("items", reviews.waitingDays(user.id(), zone));
    }

    /** How many birds each list has. */
    @GetMapping("/counts")
    public Map<String, Long> counts(@AuthenticationPrincipal AppUserPrincipal user) {
        return reviews.counts(user.id());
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
