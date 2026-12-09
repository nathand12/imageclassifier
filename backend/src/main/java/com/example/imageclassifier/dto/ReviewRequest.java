package com.example.imageclassifier.dto;

import jakarta.validation.constraints.NotBlank;

/** Body of PATCH /api/detections/{id}. */
public record ReviewRequest(@NotBlank(message = "must not be empty") String action, String species) {}
