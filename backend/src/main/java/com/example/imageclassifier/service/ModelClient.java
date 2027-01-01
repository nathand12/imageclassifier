package com.example.imageclassifier.service;

import com.example.imageclassifier.dto.BoxDto;
import com.example.imageclassifier.dto.ClassifyResponse;
import com.example.imageclassifier.model.Place;
import java.time.LocalDateTime;
import java.util.List;

/** Asks the model service what birds are on a photo. Tests replace it with a stub. */
public interface ModelClient {

    /** Photos of one series (a user and a camera) taken within seconds may be basically the same picture. */
    record Shot(String series, LocalDateTime takenAt) {}

    /**
     * @param fileName the user's original file name, sent along as the multipart file name
     * @param place where the photo was taken, or null; species that do not live there become less likely
     * @param shot with it, a photo that repeats the one before gets that answer without the model; null to always look
     * @throws ModelUnavailableException when the model cannot give an answer
     */
    ClassifyResponse classify(byte[] imageBytes, String fileName, Place place, Shot shot);

    /**
     * What the birds in these boxes look like to the model, as in ClassifyResponse.Bird.
     *
     * @throws ModelUnavailableException when the model cannot give an answer
     */
    List<byte[]> fingerprints(byte[] imageBytes, List<BoxDto> boxes);

    /**
     * How many photos the model's computer can work on at once right now.
     *
     * @throws ModelUnavailableException when the model cannot give an answer
     */
    int photosAtOnce();
}
