package com.example.imageclassifier.dto;

public record BirdSummaryDto(String id, String commonName, String scientificName, String familyCommon,
                             String habitatPrimary, ColorsDto colors) {}
