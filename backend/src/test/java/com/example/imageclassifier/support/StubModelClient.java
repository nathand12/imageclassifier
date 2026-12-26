package com.example.imageclassifier.support;

import com.example.imageclassifier.dto.BoxDto;
import com.example.imageclassifier.dto.ClassifyResponse;
import com.example.imageclassifier.model.Place;
import com.example.imageclassifier.service.ModelClient;
import com.example.imageclassifier.service.ModelUnavailableException;
import java.util.List;
import org.springframework.context.annotation.Primary;
import org.springframework.stereotype.Component;

/**
 * A fake model for the tests (no model service needed). It is found by component scan and
 * wins over the real HttpModelClient because of @Primary. Tests choose its next answer.
 */
@Primary
@Component
public class StubModelClient implements ModelClient {

    private ClassifyResponse answer;
    private boolean failing;
    private String lastFileName;
    private Place lastPlace;

    @Override
    public ClassifyResponse classify(byte[] imageBytes, String fileName, Place place) {
        lastFileName = fileName;
        lastPlace = place;
        if (failing) {
            throw new ModelUnavailableException("stub: model is down", null);
        }
        return answer;
    }

    /** Back to the default: one American Robin on a 400 x 300 image. */
    public void reset() {
        failing = false;
        answer = response(robin());
    }

    public void failFromNowOn() { failing = true; }

    public void answerWith(ClassifyResponse response) { answer = response; }

    public String lastFileName() { return lastFileName; }

    public Place lastPlace() { return lastPlace; }

    public static ClassifyResponse response(ClassifyResponse.Bird... birds) {
        return new ClassifyResponse("test-1.0", new ClassifyResponse.Size(400, 300), List.of(birds));
    }

    /** A bird whose best guess is the robin; the other guesses include one label that is not in the species table. */
    public static ClassifyResponse.Bird robin() {
        return bird(10, 20, 200, 180, false,
                guess("Turdus_migratorius", "American Robin", 0.94),
                guess("Cyanocitta_cristata", "Blue Jay", 0.03),
                guess("Cardinalis_cardinalis", "Northern Cardinal", 0.02),
                guess("Imaginary_bird", "Imaginary Bird", 0.01));
    }

    public static ClassifyResponse.Bird blueJay() {
        return bird(210, 40, 390, 250, true,
                guess("Cyanocitta_cristata", "Blue Jay", 0.71),
                guess("Turdus_migratorius", "American Robin", 0.2));
    }

    /** A bird whose best guess is not in the species table. */
    public static ClassifyResponse.Bird unknownBird() {
        return bird(1, 1, 50, 50, true, guess("Imaginary_bird", "Imaginary Bird", 0.9));
    }

    private static ClassifyResponse.Bird bird(int x1, int y1, int x2, int y2, boolean needsReview,
                                              ClassifyResponse.Guess... guesses) {
        return new ClassifyResponse.Bird(new BoxDto(x1, y1, x2, y2), 0.91, needsReview, List.of(guesses));
    }

    private static ClassifyResponse.Guess guess(String label, String commonName, double confidence) {
        return new ClassifyResponse.Guess(label, commonName, confidence);
    }
}
