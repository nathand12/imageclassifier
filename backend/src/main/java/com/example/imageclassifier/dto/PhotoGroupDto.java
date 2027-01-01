package com.example.imageclassifier.dto;

import java.util.List;

/** Photos taken together, in the order they were taken. A suggestion waits for the user's yes or no. */
public record PhotoGroupDto(long id, boolean suggestion, boolean byHand, List<PhotoSummaryDto> photos) {}
