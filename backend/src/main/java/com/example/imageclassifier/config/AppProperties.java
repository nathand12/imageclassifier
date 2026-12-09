package com.example.imageclassifier.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * The "app.*" settings from application.properties, in one typed place.
 *
 * @param uploadDir   folder where uploaded photos and thumbnails are written
 * @param speciesFile path of species_info.json, imported at start-up
 * @param modelService where the model service runs and how long to wait for it
 */
@ConfigurationProperties(prefix = "app")
public record AppProperties(String uploadDir, String speciesFile, ModelService modelService) {

    public record ModelService(String url, int timeoutSeconds) {}
}
