package com.example.imageclassifier.service;

import com.example.imageclassifier.repository.PhotoRepository;
import java.time.Instant;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

/**
 * A photo that was being identified when the app stopped would stay "identifying" for good.
 * At start-up it is marked FAILED, so the user can try it again.
 */
@Component
public class InterruptedPhotos implements ApplicationRunner {

    private final Instant started = Instant.now();
    private final PhotoRepository photos;

    public InterruptedPhotos(PhotoRepository photos) {
        this.photos = photos;
    }

    @Override
    public void run(ApplicationArguments args) {
        photos.failUnfinished(started);
    }
}
