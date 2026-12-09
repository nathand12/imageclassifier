package com.example.imageclassifier.dto;

import jakarta.validation.constraints.NotBlank;

public record SightingRequest(@NotBlank(message = "must not be empty") String speciesId) {}
