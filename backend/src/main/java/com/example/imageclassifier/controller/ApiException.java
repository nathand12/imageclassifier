package com.example.imageclassifier.controller;

import java.util.List;
import org.springframework.http.HttpStatus;

/**
 * An error we raise on purpose. ApiExceptionHandler turns it into the JSON error body.
 * The message is a sentence that is safe to show to the user.
 */
public class ApiException extends RuntimeException {

    public record FieldProblem(String field, String message) {}

    private final HttpStatus status;
    private Long photoId;
    private final List<FieldProblem> fields;

    public ApiException(HttpStatus status, String message) {
        this(status, message, List.of());
    }

    public ApiException(HttpStatus status, String message, List<FieldProblem> fields) {
        super(message);
        this.status = status;
        this.fields = fields;
    }

    public HttpStatus status() { return status; }

    public List<FieldProblem> fields() { return fields; }

    /** The photo the error is about, or null. Sent as "photo_id". */
    public Long photoId() { return photoId; }

    /** 409: the user already has this exact file. */
    public static ApiException duplicatePhoto(long photoId) {
        ApiException e = new ApiException(HttpStatus.CONFLICT, "You already have this photo.");
        e.photoId = photoId;
        return e;
    }

    // Shortcuts for the errors that appear in many places.
    public static ApiException notFoundPhoto() {
        return new ApiException(HttpStatus.NOT_FOUND, "We couldn't find that photo.");
    }

    public static ApiException notFoundDetection() {
        return new ApiException(HttpStatus.NOT_FOUND, "We couldn't find that bird on your photo.");
    }

    public static ApiException notFoundBird() {
        return new ApiException(HttpStatus.NOT_FOUND, "We couldn't find that bird.");
    }
}
