package com.example.imageclassifier.service;

import com.example.imageclassifier.config.AppProperties;
import com.example.imageclassifier.dto.BoxDto;
import com.example.imageclassifier.dto.ClassifyResponse;
import com.example.imageclassifier.model.Place;
import java.time.Duration;
import java.time.ZoneOffset;
import java.util.List;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.json.JsonMapper;

/** Calls POST {app.model-service.url}/classify and /fingerprint with the photo in the multipart field "image". */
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
    public ClassifyResponse classify(byte[] imageBytes, String fileName, Place place, Shot shot) {
        try {
            MultiValueMap<String, Object> form = formWith(imageBytes, fileName);
            if (place != null) {
                form.add("lat", Double.toString(place.latitude()));
                form.add("lon", Double.toString(place.longitude()));
            }
            if (shot != null) {
                form.add("series", shot.series());
                form.add("taken", Long.toString(shot.takenAt().toEpochSecond(ZoneOffset.UTC)));
            }
            return post("/classify", form, ClassifyResponse.class);
        } catch (RuntimeException | LinkageError e) {
            // Timeouts, refused connections, 4xx/5xx answers and unreadable JSON all end up here.
            throw new ModelUnavailableException("The model service gave no usable answer", e);
        }
    }

    private record Fingerprints(List<byte[]> fingerprints) {}

    @Override
    public List<byte[]> fingerprints(byte[] imageBytes, List<BoxDto> boxes) {
        try {
            MultiValueMap<String, Object> form = formWith(imageBytes, "photo.jpg");
            form.add("boxes", json.writeValueAsString(boxes));
            List<byte[]> answer = post("/fingerprint", form, Fingerprints.class).fingerprints();
            if (answer.size() != boxes.size()) {
                throw new IllegalStateException("Asked for " + boxes.size() + " fingerprints, got " + answer.size());
            }
            return answer;
        } catch (RuntimeException | LinkageError e) {
            throw new ModelUnavailableException("The model service gave no usable answer", e);
        }
    }

    private record Health(Integer photosAtOnce) {}

    @Override
    public int photosAtOnce() {
        try {
            String body = restClient.get().uri("/health").retrieve().body(String.class);
            return Math.max(1, json.readValue(body, Health.class).photosAtOnce());
        } catch (RuntimeException | LinkageError e) {
            throw new ModelUnavailableException("The model service gave no usable answer", e);
        }
    }

    private static MultiValueMap<String, Object> formWith(byte[] imageBytes, String fileName) {
        MultiValueMap<String, Object> form = new LinkedMultiValueMap<>();
        // A resource that reports the user's file name becomes the multipart filename.
        form.add("image", new ByteArrayResource(imageBytes) {
            @Override
            public String getFilename() {
                return fileName;
            }
        });
        return form;
    }

    // Read the answer as text and parse it ourselves, so the same JSON settings
    // (snake_case) apply as everywhere else in this app.
    private <T> T post(String path, MultiValueMap<String, Object> form, Class<T> type) {
        return json.readValue(restClient.post().uri(path).body(form).retrieve().body(String.class), type);
    }
}
