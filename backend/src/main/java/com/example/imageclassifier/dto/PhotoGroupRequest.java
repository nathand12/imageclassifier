package com.example.imageclassifier.dto;

import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;

/**
 * Body of POST /api/photos/group, /ungroup and /groups/refuse. For /group only: {@code species} is the
 * bird on all of them, or null to keep their names; {@code exact} makes a group of just these photos,
 * where otherwise the rest of the groups they were in comes along.
 */
public record PhotoGroupRequest(@NotEmpty @Size(max = 1000) List<@NotNull Long> photoIds, String species, Boolean exact) {}
