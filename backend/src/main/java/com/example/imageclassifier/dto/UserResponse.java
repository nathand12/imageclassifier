package com.example.imageclassifier.dto;

public record UserResponse(
        Long id,
        String username,
        String email
) {}
