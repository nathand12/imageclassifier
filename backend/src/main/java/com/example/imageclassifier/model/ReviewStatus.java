package com.example.imageclassifier.model;

public enum ReviewStatus {
    UNREVIEWED, CONFIRMED, CORRECTED, REJECTED,
    /** There is a bird, but nobody can tell which one. Only the user says so, never the app. */
    TOO_BLURRY,
    /** The user gave up on it: no photo like this can be identified. */
    UNRELIABLE;

    /** The user set this one aside: it has no name, counts nowhere and says nothing about other birds. */
    public boolean isSetAside() {
        return this == REJECTED || this == TOO_BLURRY || this == UNRELIABLE;
    }
}
