package com.example.imageclassifier.service;

import com.example.imageclassifier.repository.PhotoRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

/** Fills in the file hash of photos uploaded before the app kept one. Does nothing once all have it. */
@Component
public class PhotoHashBackfill implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(PhotoHashBackfill.class);

    private final PhotoRepository photos;
    private final FileStorage storage;

    public PhotoHashBackfill(PhotoRepository photos, FileStorage storage) {
        this.photos = photos;
        this.storage = storage;
    }

    @Override
    public void run(ApplicationArguments args) {
        for (PhotoRepository.StoredFile file : photos.findWithoutHash()) {
            if (!storage.exists(file.getFilePath())) {
                log.warn("Photo {} has no file on disk", file.getId());
                continue;
            }
            photos.updateHash(file.getId(), FileStorage.sha256(storage.read(file.getFilePath())));
        }
    }
}
