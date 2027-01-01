package com.example.imageclassifier.dto;

import java.util.List;

/**
 * What the model service answers to POST /classify. repeated: the photo is basically the same picture
 * as one just before, so the model did not run again; null from an older model service.
 */
public record ClassifyResponse(String modelVersion, Size image, List<Bird> birds, Boolean repeated) {

    public ClassifyResponse(String modelVersion, Size image, List<Bird> birds) {
        this(modelVersion, image, birds, false);
    }

    public record Size(int width, int height) {}

    /** fingerprint: little-endian float32 numbers (base64 in the JSON); null from an older model service. */
    public record Bird(BoxDto box, double detectorConfidence, boolean needsReview, List<Guess> top,
                       byte[] fingerprint) {}

    public record Guess(String label, String commonName, double confidence) {}
}
