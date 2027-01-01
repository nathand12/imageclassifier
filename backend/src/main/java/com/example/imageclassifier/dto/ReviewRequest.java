package com.example.imageclassifier.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;

/**
 * Body of PATCH /api/detections/{id}.
 * also: the same bird on other photos of its group, which get the same answer; null for none.
 */
public record ReviewRequest(@NotBlank(message = "must not be empty") String action, String species,
                            @Size(max = 500) List<@NotNull Long> also) {

    public ReviewRequest(String action, String species) {
        this(action, species, null);
    }
}
