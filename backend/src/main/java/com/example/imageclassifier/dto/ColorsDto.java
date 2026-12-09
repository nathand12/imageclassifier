package com.example.imageclassifier.dto;

import java.util.List;

/** Color names from the species data. Both lists may be empty. */
public record ColorsDto(List<String> primary, List<String> accent) {
    public static ColorsDto empty() { return new ColorsDto(List.of(), List.of()); }
}
