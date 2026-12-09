package com.example.imageclassifier.dto;

import java.util.List;

/** A page of a list: { items, total, next_cursor }. */
public record PageResponse<T>(List<T> items, long total, String nextCursor) {}
