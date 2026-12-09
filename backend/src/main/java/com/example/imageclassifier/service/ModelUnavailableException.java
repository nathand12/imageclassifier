package com.example.imageclassifier.service;

/** The model service is down, too slow, or answered with something we cannot use. */
public class ModelUnavailableException extends RuntimeException {

    public ModelUnavailableException(String message, Throwable cause) {
        super(message, cause);
    }
}
