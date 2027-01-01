package com.example.imageclassifier.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;

public record PhotoIdsRequest(@NotNull @Size(max = 1000) List<@NotNull Long> photoIds) {}
