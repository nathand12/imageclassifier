package com.example.imageclassifier.dto;

import com.example.imageclassifier.controller.ApiException;
import java.util.List;
import java.util.Locale;
import org.springframework.http.HttpStatus;

/**
 * What GET /api/birds is asked for. Everything is optional; a missing part does not filter.
 *
 * @param states two-letter codes of US states and Canadian provinces, e.g. "ME,NH"; a bird
 *               matches when it is found in any of them
 * @param color  one of the bird's main colours
 * @param size   "very small", "small", "medium", "large" or "very large"
 * @param seen   true: only birds the user has seen; false: only the others
 */
public record BirdFilter(String q, String habitat, List<String> states, String family, String color,
                         String size, Boolean seen, String sort) {

    /** The orders the list can be in, and the SQL for each. */
    public enum Sort {
        NAME("common_name, id"),
        NAME_DESC("common_name desc, id"),
        FAMILY("family_common nulls last, common_name, id"),
        SMALLEST("cast(data #>> '{size,mass_g}' as double precision) nulls last, common_name, id"),
        LARGEST("cast(data #>> '{size,mass_g}' as double precision) desc nulls last, common_name, id"),
        /** By the number of reports, in the chosen states or everywhere. */
        COMMON("reports desc, common_name, id"),
        RARE("reports, common_name, id");

        public final String sql;

        Sort(String sql) {
            this.sql = sql;
        }
    }

    public BirdFilter {
        q = clean(q);
        habitat = clean(habitat);
        family = clean(family);
        color = clean(color).toLowerCase(Locale.ROOT);
        size = clean(size).toLowerCase(Locale.ROOT);
        states = states == null ? List.of()
                : states.stream().map(s -> s.trim().toUpperCase(Locale.ROOT)).filter(s -> !s.isEmpty()).toList();
    }

    public Sort order() {
        if (sort == null || sort.isBlank()) {
            return Sort.NAME;
        }
        try {
            return Sort.valueOf(sort.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Some fields are not valid.",
                    List.of(new ApiException.FieldProblem("sort", "is not a known order")));
        }
    }

    private static String clean(String text) {
        return text == null ? "" : text.trim();
    }
}
