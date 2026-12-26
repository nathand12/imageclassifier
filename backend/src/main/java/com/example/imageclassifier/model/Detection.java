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

    /** Species id once CONFIRMED or CORRECTED. */
    private String confirmedSpecies;
    private Instant reviewedAt;
    /** Of a linked photo: the bird, cut from the original. */
    private String cropPath;
}
