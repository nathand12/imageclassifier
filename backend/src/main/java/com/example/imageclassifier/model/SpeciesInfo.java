package com.example.imageclassifier.model;

import com.example.imageclassifier.dto.BirdPhotoDto;
import com.example.imageclassifier.dto.ColorsDto;

/** The few species fields the app needs besides the full record. */
public record SpeciesInfo(String id, String commonName, String scientificName, ColorsDto colors,
                          BirdPhotoDto photo) {}
