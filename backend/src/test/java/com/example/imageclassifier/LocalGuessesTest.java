package com.example.imageclassifier;

import static com.example.imageclassifier.support.StubModelClient.look;
import static com.example.imageclassifier.support.StubModelClient.response;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.example.imageclassifier.dto.BoxDto;
import com.example.imageclassifier.dto.ClassifyResponse;
import com.example.imageclassifier.service.LocalGuesses;
import com.example.imageclassifier.service.Places;
import com.example.imageclassifier.support.ApiTestBase;
import com.example.imageclassifier.support.TestClient;
import com.example.imageclassifier.support.TestImages;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** Birds of the area come before birds that are not seen there, until the user says otherwise. */
class LocalGuessesTest extends ApiTestBase {

    private static final String FLORIDA = "Miami, Florida, USA";
    private static final String HAWAII = "Honolulu, Hawaii, USA";

    @Autowired private LocalGuesses guesses;
    @Autowired private Places places;
    private TestClient client;

    @BeforeEach
    void signIn() throws Exception {
        client = signedInClient("alice");
        model.answerWith(coot(true));
    }

    /** The model takes an American Coot for the Hawaiian one. */
    private static ClassifyResponse coot(boolean unsure) {
        return response(new ClassifyResponse.Bird(new BoxDto(10, 20, 200, 180), 0.9, unsure, List.of(
                new ClassifyResponse.Guess("Fulica_alai", "Hawaiian Coot", 0.42),
                new ClassifyResponse.Guess("Aythya_affinis", "Lesser Scaup", 0.03),
                new ClassifyResponse.Guess("Fulica_americana", "American Coot", 0.05)), look(0)));
    }

    private void upload(String... fields) throws Exception {
        client.uploadWith("a.jpg", TestImages.jpeg(300, 200), fields).andExpect(status().isCreated());
    }

    private void expectFirst(String species) throws Exception {
        client.get("/api/photos/1").andExpect(jsonPath("$.detections[0].species_id").value(species));
    }

    @Test
    void theBirdOfTheStateIsTheFirstGuessAndYesConfirmsIt() throws Exception {
        upload("place", FLORIDA);
        client.get("/api/photos/1")
                .andExpect(jsonPath("$.detections[0].needs_review").value(true))
                .andExpect(jsonPath("$.detections[0].top[0].common_name").value("American Coot"))
                .andExpect(jsonPath("$.detections[0].top[0].confidence").value(0.05)) // place makes nothing surer
                .andExpect(jsonPath("$.detections[0].top[1].common_name").value("Lesser Scaup"))
                .andExpect(jsonPath("$.detections[0].top[2].common_name").value("Hawaiian Coot"));
        client.patch("/api/detections/1", Map.of("action", "confirm"))
                .andExpect(jsonPath("$.confirmed_species").value("fulica_americana"))
                .andExpect(jsonPath("$.review_status").value("CONFIRMED"));
    }

    @Test
    void whereItLivesItStaysFirst() throws Exception {
        upload("place", HAWAII);
        expectFirst("fulica_alai");
    }

    @Test
    void aSureBirdKeepsItsName() throws Exception {
        model.answerWith(coot(false));
        upload("place", FLORIDA);
        expectFirst("fulica_alai");
    }

    @Test
    void theHomeAreaCountsOnlyForAPhotoWithoutAPlace() throws Exception {
        upload();
        expectFirst("fulica_alai");
        client.patch("/api/home", Map.of("states", List.of("FL", "GA"))).andExpect(status().isNoContent());
        expectFirst("fulica_americana");
        client.patch("/api/photos/1", Map.of("place", HAWAII)).andExpect(status().isOk());
        expectFirst("fulica_alai");

        // A new photo uses it at once, and without an area the model's own order is back.
        client.delete("/api/photos/1");
        upload();
        client.get("/api/photos/2").andExpect(jsonPath("$.detections[0].species_id").value("fulica_americana"));
        client.patch("/api/home", Map.of("states", List.of())).andExpect(status().isNoContent());
        client.get("/api/photos/2").andExpect(jsonPath("$.detections[0].species_id").value("fulica_alai"));
    }

    @Test
    void anAnswerStaysAndYesMeansTheBirdThatWasShown() throws Exception {
        upload();
        client.patch("/api/home", Map.of("states", List.of("FL")));
        // The page was open since before: it still showed the Hawaiian Coot.
        client.patch("/api/detections/1", Map.of("action", "confirm", "species", "fulica_alai"))
                .andExpect(jsonPath("$.confirmed_species").value("fulica_alai"));
        client.patch("/api/home", Map.of("states", List.of("HI")));
        client.get("/api/photos/1").andExpect(jsonPath("$.detections[0].confirmed_species").value("fulica_alai"))
                .andExpect(jsonPath("$.detections[0].species_id").value("fulica_americana"));
        client.patch("/api/detections/1", Map.of("action", "undo"));
        expectFirst("fulica_alai");
    }

    @Test
    void birdsFromBeforeAreOrderedWhenTheAppStarts() throws Exception {
        upload("place", HAWAII);
        jdbc.update("update photo set place = ?", FLORIDA);
        guesses.updateAll();
        expectFirst("fulica_americana");
    }

    @Test
    void theHomeAreaIsCheckedAndNeedsASignedInUser() throws Exception {
        client.patch("/api/home", Map.of("states", List.of("Florida"))).andExpect(status().isBadRequest());
        client.patch("/api/home", Map.of()).andExpect(status().isBadRequest());
        newClient().patch("/api/home", Map.of("states", List.of("FL"))).andExpect(status().isUnauthorized());
    }

    @Test
    void everyTownHasAState() {
        for (String letter : "abcdefghijklmnopqrstuvwxyz".split("")) {
            places.search(letter, 10_000).forEach(place ->
                    assertEquals(false, places.statesOf(place.name()).isEmpty(), place.name()));
        }
        assertEquals(List.of(), places.statesOf("12.30, -45.60"));
    }
}
