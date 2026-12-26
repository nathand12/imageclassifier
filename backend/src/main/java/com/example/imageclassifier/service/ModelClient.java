package com.example.imageclassifier.service;

import com.example.imageclassifier.dto.ClassifyResponse;
import com.example.imageclassifier.model.Place;

/** Asks the model service what birds are on a photo. Tests replace it with a stub. */
public interface ModelClient {

    /**
     * @param fileName the user's original file name, sent along as the multipart file name
     * @param place where the photo was taken, or null; species that do not live there become less likely
     * @throws ModelUnavailableException when the model cannot give an answer
     */
    ClassifyResponse classify(byte[] imageBytes, String fileName, Place place);
}
