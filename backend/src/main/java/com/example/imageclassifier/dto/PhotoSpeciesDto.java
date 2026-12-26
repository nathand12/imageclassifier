package com.example.imageclassifier.dto;

/** A species the user has photos of, and how many. */
public record PhotoSpeciesDto(String speciesId, String name, ColorsDto colors, int photoCount) {}
