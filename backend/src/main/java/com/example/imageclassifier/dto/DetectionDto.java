package com.example.imageclassifier.dto;

import java.util.List;

/**
 * fromGroup: the name an unsure bird has from another photo of the same bird, or null.
 * needsReview: the model was unsure, or the user is: notSure, or wrongSpecies, the name the user said no to.
 */
public record DetectionDto(long id, long photoId, BoxDto box, double detectorConfidence, boolean needsReview,
                           String speciesId, List<TopGuessDto> top, String reviewStatus,
                           String confirmedSpecies, ConfirmedDto confirmed, ConfirmedDto fromGroup,
                           boolean notSure, String wrongSpecies) {}
