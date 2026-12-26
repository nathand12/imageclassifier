package com.example.imageclassifier.dto;

/** Body of PATCH /api/photos/{id}: a name from GET /api/places, or null to forget the place. */
public record PhotoPlaceRequest(String place) {}
