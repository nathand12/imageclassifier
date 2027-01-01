package com.example.imageclassifier.dto;

import java.time.Instant;
import java.time.LocalDateTime;
import java.util.List;

/**
 * One bird that waits for the user's yes or no, with what the page needs to show it.
 * photoIds: every photo of the group on which this bird waits, this one first. One answer names it on all.
 * detectionIds: this bird on each of those photos, in the same order.
 */
public record ReviewItemDto(DetectionDto detection, BoxDto crop, String originalName, Integer width, Integer height,
                            Instant uploadedAt, LocalDateTime takenAt, String place, String linkedSha256,
                            List<Long> photoIds, List<Long> detectionIds) {}
