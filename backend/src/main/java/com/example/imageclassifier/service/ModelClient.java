package com.example.imageclassifier.service;

import com.example.imageclassifier.dto.ClassifyResponse;

/** Asks the model service what birds are on a photo. Tests replace it with a stub. */
public interface ModelClient {

    /**
     * @param fileName the user's original file name, sent along as the multipart file name
     * @throws ModelUnavailableException when the model cannot give an answer
     */
    ClassifyResponse classify(byte[] imageBytes, String fileName);
}
