package com.example.imageclassifier.dto;

/**
 * A species on the photos of a group. count: the most of them on one photo. unsure: only a guess of
 * the model so far, on every photo.
 */
public record GroupBirdDto(String name, String speciesId, ColorsDto colors, int count, boolean unsure) {}
