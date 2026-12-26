package com.example.imageclassifier.dto;

import jakarta.validation.constraints.NotBlank;

/** Body of POST /api/photos/{id}/link: the SHA-256 of the file on the user's computer. */
public record LinkRequest(@NotBlank String sha256) {}
