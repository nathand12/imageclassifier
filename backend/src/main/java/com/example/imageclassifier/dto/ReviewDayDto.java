package com.example.imageclassifier.dto;

import java.time.LocalDate;

/** A day on which photos were identified, and how many of their birds wait for the user. */
public record ReviewDayDto(LocalDate day, long birds) {}
