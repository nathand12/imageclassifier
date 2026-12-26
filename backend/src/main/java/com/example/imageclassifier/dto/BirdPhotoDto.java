package com.example.imageclassifier.dto;

/** One licensed bird photo, as stored in a species record (media.photos[n]). */
/** {@code sex} is "male" or "female" when the iNaturalist observation is tagged, else null. */
public record BirdPhotoDto(String url, String thumbUrl, String page, String license, String credit, String source,
                           String sex) {}
