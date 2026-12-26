package com.example.imageclassifier.dto;

import java.time.LocalDateTime;

/** One bird that waits for the user's yes or no, with what the page needs to show it. */
public record ReviewItemDto(DetectionDto detection, BoxDto crop, String originalName, Integer width, Integer height,
                            LocalDateTime takenAt, String place, String linkedSha256) {}
