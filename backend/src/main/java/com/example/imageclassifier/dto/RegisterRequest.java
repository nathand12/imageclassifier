package com.example.imageclassifier.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record RegisterRequest(
        @NotBlank(message = "must not be empty")
        @Size(min = 3, max = 50, message = "must be between 3 and 50 characters")
        String username,

        @NotBlank(message = "must not be empty")
        @Email(message = "must be a valid email address")
        String email,

        @NotBlank(message = "must not be empty")
        @Size(min = 12, max = 128, message = "must be between 12 and 128 characters")
        String password
) {}
