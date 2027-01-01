package com.example.imageclassifier.service;

import com.example.imageclassifier.controller.ApiException;
import java.util.List;
import org.springframework.http.HttpStatus;

/**
 * The checked "limit" and "cursor" of a list request. The cursor is the row offset written
 * as text; clients must treat it as opaque.
 */
public record PageParams(int limit, long offset) {

    public static final int DEFAULT_LIMIT = 24;
    public static final int MAX_LIMIT = 200;

    public static PageParams of(Integer limit, String cursor) {
        return of(limit, cursor, null);
    }

    /** With a page number (1 is the first) the cursor is not looked at. */
    public static PageParams of(Integer limit, String cursor, Integer page) {
        int checkedLimit = limit == null ? DEFAULT_LIMIT : limit;
        if (checkedLimit < 1 || checkedLimit > MAX_LIMIT) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Some fields are not valid.",
                    List.of(new ApiException.FieldProblem("limit", "must be between 1 and " + MAX_LIMIT)));
        }
        if (page != null) {
            if (page < 1) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "Some fields are not valid.",
                        List.of(new ApiException.FieldProblem("page", "must be 1 or more")));
            }
            return new PageParams(checkedLimit, (page - 1L) * checkedLimit);
        }
        long offset = 0;
        if (cursor != null && !cursor.isBlank()) {
            try {
                offset = Long.parseLong(cursor);
            } catch (NumberFormatException e) {
                offset = -1;
            }
            if (offset < 0) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "That cursor is not valid.");
            }
        }
        return new PageParams(checkedLimit, offset);
    }

    /** The cursor of the next page, or null when this page reached the end. */
    public String nextCursor(long total) {
        long next = offset + limit;
        return next < total ? Long.toString(next) : null;
    }
}
