package com.example.imageclassifier.dto;

import java.time.Instant;
import java.time.LocalDateTime;
import java.util.List;

public record PhotoDto(long id, String originalName, Instant uploadedAt, LocalDateTime takenAt, String camera, String place,
                       Integer width, Integer height, String status, String modelVersion,
                       List<DetectionDto> detections) {}
