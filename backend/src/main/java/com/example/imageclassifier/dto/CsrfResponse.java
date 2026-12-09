package com.example.imageclassifier.dto;

/** Answer of GET /api/auth/csrf. Serialized as { token, header_name }. */
public record CsrfResponse(String token, String headerName) {}
