package com.example.imageclassifier.dto;

import java.time.Instant;
import java.time.LocalDateTime;
import java.util.List;

/**
 * One card on My photos. commonName to reviewStatus describe the "lead bird"; birds holds every
 * bird that the user did not set aside, in the order of the photo's detections. groupSize is the number of
 * photos taken together, this one included. groupBirds: every species on them, only on the card of a group.
 * tooBlurry: how many birds the user could not tell; they are not in birds.
 */
public record PhotoSummaryDto(long id, String originalName, Instant uploadedAt, LocalDateTime takenAt, String place,
                              Integer width, Integer height, String status, int birdCount,
                              String commonName, String speciesId, ColorsDto colors, String reviewStatus,
                              List<BirdTagDto> birds, String linkedSha256, Long groupId, long groupSize, List<GroupBirdDto> groupBirds,
                              long tooBlurry) {}
