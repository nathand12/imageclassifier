package com.example.imageclassifier.service;

import com.drew.imaging.ImageMetadataReader;
import com.drew.lang.GeoLocation;
import com.drew.metadata.Metadata;
import com.drew.metadata.exif.ExifIFD0Directory;
import com.drew.metadata.exif.ExifSubIFDDirectory;
import com.drew.metadata.exif.GpsDirectory;
import java.io.ByteArrayInputStream;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.Date;
import java.util.TimeZone;
import org.springframework.stereotype.Component;

/** Reads the taken-at time, the camera, the GPS place and the orientation note from a photo. */
@Component
public class ExifReader {

    public ExifInfo read(byte[] bytes) {
        try {
            Metadata metadata = ImageMetadataReader.readMetadata(new ByteArrayInputStream(bytes));
            ExifIFD0Directory main = metadata.getFirstDirectoryOfType(ExifIFD0Directory.class);
            ExifSubIFDDirectory details = metadata.getFirstDirectoryOfType(ExifSubIFDDirectory.class);

            int orientation = 1;
            String camera = null;
            Date taken = null;
            if (main != null) {
                if (main.containsTag(ExifIFD0Directory.TAG_ORIENTATION)) {
                    orientation = main.getInteger(ExifIFD0Directory.TAG_ORIENTATION);
                }
                camera = cameraName(main.getString(ExifIFD0Directory.TAG_MAKE), main.getString(ExifIFD0Directory.TAG_MODEL));
                taken = main.getDate(ExifIFD0Directory.TAG_DATETIME, TimeZone.getTimeZone("UTC"));
            }
            if (details != null) {
                Date original = details.getDateOriginal(TimeZone.getTimeZone("UTC"));
                if (original != null) {
                    taken = original;
                }
            }
            if (orientation < 1 || orientation > 8) {
                orientation = 1;
            }
            // The camera clock has no time zone. Reading it as UTC and showing it as UTC
            // gives back exactly the digits the camera wrote.
            LocalDateTime takenAt = taken == null ? null
                    : LocalDateTime.ofInstant(taken.toInstant(), ZoneOffset.UTC);
            GpsDirectory gps = metadata.getFirstDirectoryOfType(GpsDirectory.class);
            GeoLocation point = gps == null ? null : gps.getGeoLocation();
            boolean known = point != null && !point.isZero(); // 0, 0 is what a camera writes without a signal
            return new ExifInfo(takenAt, camera, orientation,
                    known ? point.getLatitude() : null, known ? point.getLongitude() : null);
        } catch (Exception e) {
            // Not every photo has metadata, and broken metadata must not stop an upload.
            return ExifInfo.none();
        }
    }

    // "FUJIFILM" + "X-T5" -> "FUJIFILM X-T5". Many cameras repeat the make inside the model.
    private static String cameraName(String make, String model) {
        make = make == null ? "" : make.trim();
        model = model == null ? "" : model.trim();
        String name = model.toLowerCase().startsWith(make.toLowerCase()) ? model : (make + " " + model).trim();
        return name.isEmpty() ? null : name;
    }
}
