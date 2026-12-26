package com.example.imageclassifier.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;

/** Body of POST /api/photos/known: the SHA-256 of files on the user's computer. */
public record KnownPhotosRequest(@NotNull @Size(max = 5000) List<String> sha256) {}
