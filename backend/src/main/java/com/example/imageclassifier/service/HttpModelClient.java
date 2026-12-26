package com.example.imageclassifier.service;

import com.example.imageclassifier.config.AppProperties;
import com.example.imageclassifier.dto.ClassifyResponse;
import com.example.imageclassifier.model.Place;
import java.time.Duration;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.json.JsonMapper;

/** Calls POST {app.model-service.url}/classify with the photo in the multipart field "image". */
@Component
public class HttpModelClient implements ModelClient {

    private final RestClient restClient;
    private final JsonMapper json;

    public HttpModelClient(AppProperties properties, JsonMapper json) {
        Duration timeout = Duration.ofSeconds(properties.modelService().timeoutSeconds());
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(timeout);
        factory.setReadTimeout(timeout);
        this.restClient = RestClient.builder()
                .baseUrl(properties.modelService().url())
                .requestFactory(factory)
                .build();
        this.json = json;
    }

    @Override
    public ClassifyResponse classify(byte[] imageBytes, String fileName, Place place) {
        try {
            // A resource that reports the user's file name becomes the multipart filename.
            MultiValueMap<String, Object> form = new LinkedMultiValueMap<>();
            form.add("image", new ByteArrayResource(imageBytes) {
                @Override
                public String getFilename() {
                    return fileName;
                }
            });

            if (place != null) {
                form.add("lat", Double.toString(place.latitude()));
                form.add("lon", Double.toString(place.longitude()));
            }

            // Read the answer as text and parse it ourselves, so the same JSON settings
            // (snake_case) apply as everywhere else in this app.
            String body = restClient.post()
                    .uri("/classify")
                    .body(form)
                    .retrieve()
                    .body(String.class);
            return json.readValue(body, ClassifyResponse.class);
        } catch (RuntimeException | LinkageError e) {
            // Timeouts, refused connections, 4xx/5xx answers and unreadable JSON all end up here.
            throw new ModelUnavailableException("The model service gave no usable answer", e);
        }
    }
}
