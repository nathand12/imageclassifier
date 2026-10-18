package com.example.imageclassifier.model;

import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

@Entity
@Table(name = "\"Image\"")
public class Image {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne
    @JoinColumn(name = "user_id")
    private User user;

    public Image() {}

    public Image(User user, String name, String filePath, String metadata, double confidence, String species) {
        this.user = user;
        this.name = name;
        this.filePath = filePath;
        this.metadata = metadata;
        this.confidence = confidence;
        this.species = species;
    }

    public Long getId() { return this.id; }
    public User getUser() { return this.user; }
    public Long getUserId() { return this.user != null ? this.user.getId() : null; }
    public String getName() { return this.name; }
    public String getFilePath() { return this.filePath; }
    public String getMetadata() { return this.metadata; }
    public double getConfidence() { return this.confidence; }
    public String getSpecies() { return this.species; }

    public void setId(Long id) { this.id = id; }
    public void setUser(User user) { this.user = user; }
    public void setName(String name) { this.name = name; }
    public void setFilePath(String filePath) { this.filePath = filePath; }
    public void setMetadata(String metadata) { this.metadata = metadata; }
    public void setConfidence(double confidence) { this.confidence = confidence; }
    public void setSpecies(String species) { this.species = species; }

    private String name;
    private String filePath;
    private String metadata;
    private double confidence;
    private String species;
}