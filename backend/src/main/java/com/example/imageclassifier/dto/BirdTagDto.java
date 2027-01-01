package com.example.imageclassifier.dto;

/**
 * One bird on a My photos card: which species it is tagged as and where it is on the photo.
 * fromGroup: the name comes from another photo of the same bird.
 */
public record BirdTagDto(long detectionId, String speciesId, String name, BoxDto box, ColorsDto colors,
                         String reviewStatus, boolean needsReview, boolean fromGroup) {}
