package com.example.imageclassifier.dto;

import java.time.Instant;
import java.time.LocalDateTime;
import java.util.List;

/**
 * One card on My photos. commonName to reviewStatus describe the "lead bird"; birds holds every
 * bird that was not rejected, in the order of the photo's detections.
 */
public record PhotoSummaryDto(long id, String originalName, Instant uploadedAt, LocalDateTime takenAt, String place,
                              Integer width, Integer height, String status, int birdCount,
                              String commonName, String speciesId, ColorsDto colors, String reviewStatus,
                              List<BirdTagDto> birds, String linkedSha256) {}
