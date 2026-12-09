package com.example.imageclassifier.dto;

import java.util.List;

public record DetectionDto(long id, long photoId, BoxDto box, double detectorConfidence, boolean needsReview,
                           String speciesId, List<TopGuessDto> top, String reviewStatus,
                           String confirmedSpecies, ConfirmedDto confirmed) {}
