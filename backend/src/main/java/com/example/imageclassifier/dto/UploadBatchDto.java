package com.example.imageclassifier.dto;

import java.time.Instant;

/** Photos uploaded one after the other on one day: at or after {@code from} and before {@code to}. */
public record UploadBatchDto(Instant from, Instant to, int photos) {}
