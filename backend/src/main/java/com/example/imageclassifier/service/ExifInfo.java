package com.example.imageclassifier.service;

import java.time.LocalDateTime;

/** What we use from a photo's metadata. orientation is 1 to 8 (1 = upright). latitude and longitude come together or not at all. */
public record ExifInfo(LocalDateTime takenAt, String camera, int orientation, Double latitude, Double longitude) {

    public static ExifInfo none() { return new ExifInfo(null, null, 1, null, null); }

    /** Orientations 5 to 8 turn the photo by a quarter, so width and height trade places. */
    public boolean swapsWidthAndHeight() { return orientation >= 5 && orientation <= 8; }
}
