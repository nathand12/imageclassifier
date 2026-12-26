package com.example.imageclassifier.dto;

import java.util.List;

/** What the model service answers to POST /classify. */
public record ClassifyResponse(String modelVersion, Size image, List<Bird> birds) {

    public record Size(int width, int height) {}

    public record Bird(BoxDto box, double detectorConfidence, boolean needsReview, List<Guess> top) {}

    public record Guess(String label, String commonName, double confidence) {}
}
