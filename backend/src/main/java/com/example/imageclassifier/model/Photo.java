package com.example.imageclassifier.model;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.time.LocalDateTime;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** One uploaded photo. It points to its owner and its detections by id, not by object link. */
@Entity
@Table(name = "photo")
@Getter
@Setter
@NoArgsConstructor
public class Photo {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private Long userId;
    private String originalName;
    /** Relative to app.upload-dir. */
    private String filePath;
    private String thumbPath;
    /** The photo itself is in the user's own folder; filePath is a preview. */
    private boolean linked;
    private Integer width;
    private Integer height;
    /** Camera clock, no time zone. */
    private LocalDateTime takenAt;
    private String camera;
    private Double latitude;
    private Double longitude;
    /** The name shown for that point: "Hamilton, Ontario, Canada". */
    private String place;
    @Column(name = "content_sha256")
    private String contentSha256;
    private Instant uploadedAt;
    // Only BurstGroups and PhotoGroups write these, with SQL: saving a photo must not put back an old value.
    /** Photos taken together share this number; null for a photo on its own. */
    @Column(insertable = false, updatable = false)
    private Long groupId;
    /** Photos that may show the same bird share this number, until the user has answered. */
    @Column(insertable = false, updatable = false)
    private Long suggestionId;

    @Enumerated(EnumType.STRING)
    private PhotoStatus status;

    private String modelVersion;
}
