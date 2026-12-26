package com.example.imageclassifier.dto;

import java.time.Instant;

/** One species the user has seen. {@code photo} is the first photo in the guide, or null. */
public record SightingRowDto(String speciesId, String name, int count, int manualCount,
                             Instant firstSeen, Instant lastSeen, ColorsDto colors, BirdPhotoDto photo) {}
