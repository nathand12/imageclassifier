package com.example.imageclassifier.dto;

import java.time.Instant;

/** One card on My photos. The last four fields describe the "lead bird" (API.md 4.1). */
public record PhotoSummaryDto(long id, String originalName, Instant uploadedAt, String status, int birdCount,
                              String commonName, String speciesId, ColorsDto colors, String reviewStatus) {}
