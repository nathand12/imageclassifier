package com.example.imageclassifier.dto;

/** Pixels of the photo as displayed, origin top left. */
public record BoxDto(int x1, int y1, int x2, int y2) {}
