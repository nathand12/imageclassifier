package com.example.imageclassifier.dto;

import jakarta.validation.constraints.NotNull;
import java.util.List;

/**
 * How it was before a change of the groups. The page sends it back to POST /api/photos/groups/restore
 * to undo the change. {@code refused}: photos that the user wants to keep apart.
 */
public record GroupUndo(@NotNull List<@NotNull PhotoState> photos, @NotNull List<@NotNull BirdState> birds,
                        @NotNull List<@NotNull Long> refused) {

    public record PhotoState(long id, Long groupId, boolean byHand) {}

    /** species is null for a bird without an answer. */
    public record BirdState(long id, String species) {}
}
