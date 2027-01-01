package com.example.imageclassifier.config;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * The "app.*" settings from application.properties, in one typed place.
 *
 * @param uploadDir   folder where uploaded photos and thumbnails are written
 * @param speciesFile path of species_info.json, imported at start-up
 * @param modelService where the model service runs and how long to wait for it
 * @param bursts      when photos belong together, and when their birds are the same
 */
@ConfigurationProperties(prefix = "app")
public record AppProperties(String uploadDir, String speciesFile, ModelService modelService, @DefaultValue Bursts bursts) {

    public record ModelService(String url, int timeoutSeconds) {}

    /**
     * How alike two birds are goes from 0 to 1. Measured on 178 birds of the user's own photos
     * (2026-12-31): birds of different species reach 0.52 at most and are mostly under 0.4; in a burst
     * every bird has a partner of 0.59 or more, nearly always over 0.72.
     *
     * @param burstSeconds   photos at most this far apart are a burst
     * @param laterSeconds   photos at most this far apart can be suggested as the same bird
     * @param alike          in a burst: the same bird, so a sure photo names an unsure one
     * @param alikeSameGuess in a burst, when the model's first guess is the same too
     * @param doubtful       in a burst: ask the user from here on
     * @param alikeLater     outside a burst: ask the user from here on
     * @param backfill       compare the photos from before fingerprints were kept
     */
    public record Bursts(@DefaultValue("10") int burstSeconds, @DefaultValue("300") int laterSeconds,
                         @DefaultValue("0.65") double alike, @DefaultValue("0.55") double alikeSameGuess,
                         @DefaultValue("0.45") double doubtful, @DefaultValue("0.75") double alikeLater,
                         @DefaultValue("true") boolean backfill) {}
}
