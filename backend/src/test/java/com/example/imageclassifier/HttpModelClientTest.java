package com.example.imageclassifier;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.example.imageclassifier.config.AppProperties;
import com.example.imageclassifier.dto.ClassifyResponse;
import com.example.imageclassifier.model.Place;
import com.example.imageclassifier.service.HttpModelClient;
import com.example.imageclassifier.service.ModelUnavailableException;
import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.PropertyNamingStrategies;

/** Tests the real HTTP client against a tiny fake model service started inside the test. */
class HttpModelClientTest {

    private HttpServer server;
    private final AtomicReference<String> requestBody = new AtomicReference<>();
    private volatile int status = 200;
    private volatile String answer = "";

    @BeforeEach
    void startFakeService() throws Exception {
        server = HttpServer.create(new InetSocketAddress("localhost", 0), 0);
        server.createContext("/classify", exchange -> {
            requestBody.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.ISO_8859_1));
            byte[] bytes = answer.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(status, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        server.start();
    }

    @AfterEach
    void stopFakeService() {
        server.stop(0);
    }

    private HttpModelClient client(int port) {
        JsonMapper json = JsonMapper.builder()
                .propertyNamingStrategy(PropertyNamingStrategies.SNAKE_CASE)
                .disable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
                .build();
        return new HttpModelClient(new AppProperties("x", "y",
                new AppProperties.ModelService("http://localhost:" + port, 5)), json);
    }

    @Test
    void sendsTheImageInPartNamedImageWithTheOriginalFileNameAndParsesTheAnswer() {
        answer = """
                {"model_version":"0.3.0","image":{"width":4000,"height":3000},
                 "birds":[{"box":{"x1":1,"y1":2,"x2":3,"y2":4},"detector_confidence":0.91,"needs_review":false,
                           "top":[{"label":"Turdus_migratorius","common_name":"American Robin","confidence":0.94}]}]}""";

        ClassifyResponse response = client(server.getAddress().getPort()).classify(new byte[] {1, 2, 3}, "IMG_0193.jpg",
                new Place("Hamilton", 43.25, -79.84));

        assertTrue(requestBody.get().contains("name=\"image\""));
        assertTrue(requestBody.get().contains("filename=\"IMG_0193.jpg\""));
        assertEquals("0.3.0", response.modelVersion());
        assertEquals(4000, response.image().width());
        assertEquals(1, response.birds().size());
        assertEquals(2, response.birds().get(0).box().y1());
        assertEquals("American Robin", response.birds().get(0).top().get(0).commonName());
    }

    @Test
    void anErrorAnswerBecomesModelUnavailable() {
        status = 503;
        answer = "{\"status\":\"loading\"}";
        assertThrows(ModelUnavailableException.class,
                () -> client(server.getAddress().getPort()).classify(new byte[] {1}, "a.jpg", null));
    }

    @Test
    void aNonJsonAnswerBecomesModelUnavailable() {
        answer = "not json";
        assertThrows(ModelUnavailableException.class,
                () -> client(server.getAddress().getPort()).classify(new byte[] {1}, "a.jpg", null));
    }

    @Test
    void nothingListeningBecomesModelUnavailable() {
        int closedPort = server.getAddress().getPort();
        server.stop(0);
        assertThrows(ModelUnavailableException.class, () -> client(closedPort).classify(new byte[] {1}, "a.jpg", null));
    }
}
