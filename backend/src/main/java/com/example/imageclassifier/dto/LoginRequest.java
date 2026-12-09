package com.example.imageclassifier.dto;

import jakarta.validation.constraints.NotBlank;

public record LoginRequest(
        @NotBlank(message = "must not be empty") String email,
        @NotBlank(message = "must not be empty") String password
) {}
