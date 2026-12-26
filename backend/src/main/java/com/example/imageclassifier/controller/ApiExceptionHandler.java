package com.example.imageclassifier.controller;

import java.net.URI;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.multipart.support.MissingServletRequestPartException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.ServletWebRequest;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;
import org.springframework.http.converter.HttpMessageNotReadableException;

/**
 * The one place where every error becomes the JSON error body
 * (Spring's ProblemDetail, with an extra "fields" list on validation errors).
 *
 * It extends Spring's ResponseEntityExceptionHandler, which already handles the common web
 * errors (wrong method, wrong content type, ...). We override the ones whose sentence the
 * contract fixes, and add our own exceptions, security errors and a last "anything else".
 */
@RestControllerAdvice
public class ApiExceptionHandler extends ResponseEntityExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(ApiExceptionHandler.class);

    // ---- our own errors ----------------------------------------------------------------

    @ExceptionHandler(ApiException.class)
    ResponseEntity<Object> handleApiException(ApiException ex, WebRequest request) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(ex.status(), ex.getMessage());
        if (!ex.fields().isEmpty()) {
            problem.setProperty("fields", ex.fields());
        }
        if (ex.photoId() != null) {
            problem.setProperty("photo_id", ex.photoId());
        }
        return respond(problem, request);
    }

    // ---- security errors (arrive from the security filters, see SecurityConfig) -----------

    @ExceptionHandler(AuthenticationException.class)
    ResponseEntity<Object> handleNotSignedIn(AuthenticationException ex, WebRequest request) {
        return respond(ProblemDetail.forStatusAndDetail(HttpStatus.UNAUTHORIZED, "You need to sign in."), request);
    }

    // The only way to be denied is a missing or wrong CSRF token.
    @ExceptionHandler(AccessDeniedException.class)
    ResponseEntity<Object> handleDenied(AccessDeniedException ex, WebRequest request) {
        return respond(ProblemDetail.forStatusAndDetail(HttpStatus.FORBIDDEN,
                "Your session expired. Reload the page and try again."), request);
    }

    // ---- validation and bad requests -------------------------------------------------------

    @Override
    protected ResponseEntity<Object> handleMethodArgumentNotValid(
            MethodArgumentNotValidException ex, HttpHeaders headers, HttpStatusCode status, WebRequest request) {
        List<ApiException.FieldProblem> fields = ex.getBindingResult().getFieldErrors().stream()
                .map(error -> new ApiException.FieldProblem(error.getField(), error.getDefaultMessage()))
                .toList();
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, "Some fields are not valid.");
        problem.setProperty("fields", fields);
        return respond(problem, request);
    }

    @Override
    protected ResponseEntity<Object> handleHttpMessageNotReadable(
            HttpMessageNotReadableException ex, HttpHeaders headers, HttpStatusCode status, WebRequest request) {
        return respond(ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, "Some fields are not valid."), request);
    }

    @Override
    protected ResponseEntity<Object> handleMissingServletRequestPart(
            MissingServletRequestPartException ex, HttpHeaders headers, HttpStatusCode status, WebRequest request) {
        return respond(ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST,
                "Send the photo in a form part named 'file'."), request);
    }

    @Override
    protected ResponseEntity<Object> handleMissingServletRequestParameter(
            MissingServletRequestParameterException ex, HttpHeaders headers, HttpStatusCode status, WebRequest request) {
        return respond(ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST,
                "The parameter '" + ex.getParameterName() + "' is required."), request);
    }

    @Override
    protected ResponseEntity<Object> handleMaxUploadSizeExceededException(
            MaxUploadSizeExceededException ex, HttpHeaders headers, HttpStatusCode status, WebRequest request) {
        return respond(ProblemDetail.forStatusAndDetail(HttpStatus.CONTENT_TOO_LARGE,
                "That file is larger than 20 MB."), request);
    }

    // ---- anything else ---------------------------------------------------------------------

    @ExceptionHandler(Exception.class)
    ResponseEntity<Object> handleUnexpected(Exception ex, WebRequest request) {
        log.error("Unexpected error", ex);
        return respond(ProblemDetail.forStatusAndDetail(HttpStatus.INTERNAL_SERVER_ERROR,
                "Something went wrong on our side."), request);
    }

    /** Spring's own handlers (405, 415, 404, ...) end here too, so "instance" is always filled in. */
    @Override
    protected ResponseEntity<Object> handleExceptionInternal(
            Exception ex, Object body, HttpHeaders headers, HttpStatusCode statusCode, WebRequest request) {
        ResponseEntity<Object> response = super.handleExceptionInternal(ex, body, headers, statusCode, request);
        if (response != null && response.getBody() instanceof ProblemDetail problem) {
            setInstance(problem, request);
        }
        return response;
    }

    private ResponseEntity<Object> respond(ProblemDetail problem, WebRequest request) {
        setInstance(problem, request);
        return ResponseEntity.status(problem.getStatus()).body(problem);
    }

    private void setInstance(ProblemDetail problem, WebRequest request) {
        if (problem.getInstance() == null && request instanceof ServletWebRequest web) {
            problem.setInstance(URI.create(web.getRequest().getRequestURI()));
        }
    }
}
