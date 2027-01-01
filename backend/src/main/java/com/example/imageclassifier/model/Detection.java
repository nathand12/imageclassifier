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
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/** One bird the model found on a photo. */
@Entity
@Table(name = "detection")
@Getter
@Setter
@NoArgsConstructor
public class Detection {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private Long photoId;
    @Column(name = "box_x1")
    private int boxX1;
    @Column(name = "box_y1")
    private int boxY1;
    @Column(name = "box_x2")
    private int boxX2;
    @Column(name = "box_y2")
    private int boxY2;
    private double detectorConfidence;
    private String topLabel;
    private double topConfidence;
    private boolean needsReview;

    /** The model's guesses as JSON text: [{label, common_name, confidence}, ...]. */
    @Column(name = "top_k")
    @JdbcTypeCode(SqlTypes.JSON)
    private String topK;

    @Enumerated(EnumType.STRING)
    private ReviewStatus reviewStatus = ReviewStatus.UNREVIEWED;

    /** The user could not say which bird it is. Still UNREVIEWED: it waits, but outside the review. */
    private boolean notSure;
    /** The name the user said no to, while there is no other. Also still UNREVIEWED. */
    private String wrongSpecies;

    /** Species id once CONFIRMED or CORRECTED. */
    private String confirmedSpecies;
    private Instant reviewedAt;
    /** Of a linked photo: the bird, cut from the original. */
    private String cropPath;

    // Only BurstGroups writes these, with SQL.
    /** The birds of a group that are the same bird share this number. */
    @Column(insertable = false, updatable = false)
    private Long sameBirdId;
    /** The species of an unsure bird, taken from a sure photo of the same bird. */
    @Column(insertable = false, updatable = false)
    private String groupSpecies;

    /** The model was unsure and nobody answered. */
    public boolean isUnanswered() {
        return needsReview && reviewStatus == ReviewStatus.UNREVIEWED;
    }

    /** The model was unsure about the name, or the user is. */
    public boolean isUnsure() {
        return needsReview || notSure || wrongSpecies != null;
    }

    /** It still needs a name from the user, and no other photo of the group gives one. */
    public boolean waits() {
        return isUnsure() && reviewStatus == ReviewStatus.UNREVIEWED && groupSpecies == null;
    }

    /** The name comes from another photo of the group. An answer of the user counts more. */
    public boolean isNamedByGroup() {
        return groupSpecies != null && reviewStatus == ReviewStatus.UNREVIEWED;
    }
}
