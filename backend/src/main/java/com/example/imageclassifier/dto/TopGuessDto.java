package com.example.imageclassifier.dto;

/** One guess of the model, with the species-table details added; photo is from the guide. */
public record TopGuessDto(String label, String commonName, double confidence,
                          String speciesId, String scientificName, ColorsDto colors, BirdPhotoDto photo) {}
