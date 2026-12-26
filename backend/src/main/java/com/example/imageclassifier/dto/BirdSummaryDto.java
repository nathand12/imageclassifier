package com.example.imageclassifier.dto;

/** One row of GET /api/birds. {@code photo} is the first photo of the bird, or null when it has none. */
public record BirdSummaryDto(String id, String commonName, String scientificName, String familyCommon,
                             String habitatPrimary, ColorsDto colors, BirdPhotoDto photo) {}
