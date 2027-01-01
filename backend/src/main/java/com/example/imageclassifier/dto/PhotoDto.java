package com.example.imageclassifier.dto;

import java.time.Instant;
import java.time.LocalDateTime;
import java.util.List;

/** linkedSha256 names the original in the user's own folder; null when the app has the photo itself. */
public record PhotoDto(long id, String originalName, Instant uploadedAt, LocalDateTime takenAt, String camera, String place,
                       Integer width, Integer height, String status, String modelVersion,
                       List<DetectionDto> detections, String linkedSha256,
                       Long groupId, long groupSize, Long suggestionId) {}
