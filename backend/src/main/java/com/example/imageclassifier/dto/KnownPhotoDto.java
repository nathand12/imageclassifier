package com.example.imageclassifier.dto;

/** A photo the user already has. Not linked means that the app keeps its own full copy. */
public record KnownPhotoDto(String sha256, long id, boolean linked) {}
