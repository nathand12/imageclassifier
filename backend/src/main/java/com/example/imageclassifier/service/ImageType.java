package com.example.imageclassifier.service;

import java.util.Optional;

/** The two file types we accept, recognised from the file's first bytes (never from its name). */
public enum ImageType {
    JPEG("image/jpeg", "jpg"),
    PNG("image/png", "png");

    private final String contentType;
    private final String extension;

    ImageType(String contentType, String extension) {
        this.contentType = contentType;
        this.extension = extension;
    }

    public String contentType() { return contentType; }

    public String extension() { return extension; }

    public static Optional<ImageType> sniff(byte[] bytes) {
        if (bytes.length >= 3 && (bytes[0] & 0xFF) == 0xFF && (bytes[1] & 0xFF) == 0xD8 && (bytes[2] & 0xFF) == 0xFF) {
            return Optional.of(JPEG);
        }
        int[] png = {0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A};
        if (bytes.length >= png.length) {
            for (int i = 0; i < png.length; i++) {
                if ((bytes[i] & 0xFF) != png[i]) {
                    return Optional.empty();
                }
            }
            return Optional.of(PNG);
        }
        return Optional.empty();
    }

    /** The type of a stored file, from the extension we gave it when saving. */
    public static ImageType fromStoredPath(String path) {
        return path.endsWith(".png") ? PNG : JPEG;
    }
}
