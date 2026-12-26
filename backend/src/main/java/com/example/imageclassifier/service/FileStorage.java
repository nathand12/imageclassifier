package com.example.imageclassifier.service;

import com.example.imageclassifier.config.AppProperties;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * Reads and writes files under app.upload-dir. Files go in one folder per user and get a
 * generated name; the name the user gave the file is only kept in the database.
 * Paths handed out and stored are relative to the upload folder.
 */
@Component
public class FileStorage {

    private final Path root;

    public FileStorage(AppProperties properties) {
        this.root = Path.of(properties.uploadDir()).toAbsolutePath().normalize();
    }

    /** Saves bytes as userId/random-name.extension and returns that relative path. */
    public String save(long userId, byte[] bytes, String suffix) {
        String relative = userId + "/" + UUID.randomUUID() + suffix;
        Path target = resolve(relative);
        try {
            Files.createDirectories(target.getParent());
            // Write to a temporary name first, so a half-written file is never served.
            Path temp = target.resolveSibling(target.getFileName() + ".part");
            Files.write(temp, bytes);
            Files.move(temp, target, StandardCopyOption.REPLACE_EXISTING);
        } catch (IOException e) {
            throw new UncheckedIOException("Could not save " + relative, e);
        }
        return relative;
    }

    /** The fingerprint of a file: two photos with the same one are the same file. */
    public static String sha256(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e); // every Java has SHA-256
        }
    }

    public byte[] read(String relative) {
        try {
            return Files.readAllBytes(resolve(relative));
        } catch (IOException e) {
            throw new UncheckedIOException("Could not read " + relative, e);
        }
    }

    public boolean exists(String relative) {
        return relative != null && Files.isRegularFile(resolve(relative));
    }

    public Path resolve(String relative) {
        Path path = root.resolve(relative).normalize();
        if (!path.startsWith(root)) {
            throw new IllegalArgumentException("Path escapes the upload folder");
        }
        return path;
    }

    public void deleteQuietly(String relative) {
        if (relative == null) {
            return;
        }
        try {
            Files.deleteIfExists(resolve(relative));
        } catch (IOException e) {
            // A leftover file is not worth failing the request for.
        }
    }
}
