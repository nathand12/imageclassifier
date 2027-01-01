package com.example.imageclassifier;

import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.nullValue;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.doAnswer;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.example.imageclassifier.service.ThumbnailMaker;
import com.example.imageclassifier.support.ApiTestBase;
import com.example.imageclassifier.support.StubModelClient;
import com.example.imageclassifier.support.TestClient;
import com.example.imageclassifier.support.TestImages;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MvcResult;
import tools.jackson.databind.JsonNode;

class PhotoApiTest extends ApiTestBase {

    @MockitoSpyBean ThumbnailMaker thumbnailMaker;
    @Autowired com.example.imageclassifier.repository.PhotoRepository photoRows;
    @Autowired com.example.imageclassifier.service.FileStorage storage;

    private long uploadJpeg(TestClient client, String name) throws Exception {
        // Many tests upload the same picture again and again, which is fine for them.
        MvcResult result = client.uploadWith(name, TestImages.jpeg(300, 200), "keep_duplicate", "true").andExpect(status().isCreated()).andReturn();
        return json.readTree(result.getResponse().getContentAsString()).get("id").asLong();
    }

    @Test
    void uploadIsClassifiedWithDetectionsFromTheModel() throws Exception {
        TestClient client = signedInClient("ann");

        client.upload("IMG_0193.jpg", "image/jpeg", TestImages.jpeg(300, 200))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.original_name").value("IMG_0193.jpg"))
                .andExpect(jsonPath("$.status").value("CLASSIFIED"))
                .andExpect(jsonPath("$.model_version").value("test-1.0"))
                .andExpect(jsonPath("$.width").value(400))   // the model's size wins
                .andExpect(jsonPath("$.height").value(300))
                .andExpect(jsonPath("$.taken_at").value(nullValue()))
                .andExpect(jsonPath("$.camera").value(nullValue()))
                .andExpect(jsonPath("$.detections", hasSize(1)))
                .andExpect(jsonPath("$.detections[0].box.x1").value(10))
                .andExpect(jsonPath("$.detections[0].species_id").value("turdus_migratorius"))
                .andExpect(jsonPath("$.detections[0].review_status").value("UNREVIEWED"))
                .andExpect(jsonPath("$.detections[0].confirmed_species").value(nullValue()))
                .andExpect(jsonPath("$.detections[0].confirmed").value(nullValue()))
                .andExpect(jsonPath("$.detections[0].top", hasSize(4)))
                .andExpect(jsonPath("$.detections[0].top[0].scientific_name").value("Turdus migratorius"))
                .andExpect(jsonPath("$.detections[0].top[0].colors.primary").isArray())
                // A guess that is not in the species table:
                .andExpect(jsonPath("$.detections[0].top[3].species_id").value(nullValue()))
                .andExpect(jsonPath("$.detections[0].top[3].scientific_name").value("Imaginary bird"));

        assertEquals("IMG_0193.jpg", model.lastFileName());
    }

    @Test
    void exifGivesTakenAtAndCamera() throws Exception {
        TestClient client = signedInClient("ann");
        byte[] photo = TestImages.jpegWithExif(300, 200, 1, "FUJIFILM", "X-T5", "2027:01:18 07:41:12");

        client.upload("cam.jpg", "image/jpeg", photo)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.taken_at").value("2027-01-18T07:41:12"))
                .andExpect(jsonPath("$.camera").value("FUJIFILM X-T5"));
    }

    @Test
    void whenTheModelFailsTheUploadStillAnswers201WithStatusFailedAndClassifyAgainWorks() throws Exception {
        TestClient client = signedInClient("ann");
        model.failFromNowOn();

        MvcResult result = client.upload("a.jpg", "image/jpeg", TestImages.jpeg(300, 200))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("FAILED"))
                .andExpect(jsonPath("$.model_version").value(nullValue()))
                .andExpect(jsonPath("$.detections", hasSize(0)))
                .andExpect(jsonPath("$.width").value(300))   // measured by the backend
                .andExpect(jsonPath("$.height").value(200))
                .andReturn();
        long id = json.readTree(result.getResponse().getContentAsString()).get("id").asLong();

        // Still down: answers 200 and stays FAILED.
        client.post("/api/photos/" + id + "/classify", null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("FAILED"));

        model.reset();
        client.post("/api/photos/" + id + "/classify", null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CLASSIFIED"))
                .andExpect(jsonPath("$.detections", hasSize(1)));

        client.post("/api/photos/" + id + "/classify", null)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.detail").value("This photo has already been identified."));
    }

    @Test
    void failedPhotoWithARotatedOrientationSwapsWidthAndHeight() throws Exception {
        TestClient client = signedInClient("ann");
        model.failFromNowOn();

        client.upload("sideways.jpg", "image/jpeg", TestImages.jpegWithExif(300, 200, 6, "Cam", "Cam 1", "2027:01:18 07:41:12"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.width").value(200))
                .andExpect(jsonPath("$.height").value(300));
    }

    @Test
    void uploadChecksSizeTypeAndPart() throws Exception {
        TestClient client = signedInClient("ann");

        byte[] tooBig = new byte[20 * 1024 * 1024 + 1];
        tooBig[0] = (byte) 0xFF; tooBig[1] = (byte) 0xD8; tooBig[2] = (byte) 0xFF;
        client.upload("big.jpg", "image/jpeg", tooBig)
                .andExpect(status().isPayloadTooLarge())
                .andExpect(jsonPath("$.detail").value("That file is larger than 20 MB."));

        client.upload("notes.jpg", "image/jpeg", "just text, not a picture".getBytes())
                .andExpect(status().isUnsupportedMediaType())
                .andExpect(jsonPath("$.detail").value("Only JPEG and PNG photos can be identified."));

        client.uploadNothing().andExpect(status().isBadRequest());

        // The type comes from the bytes: a PNG with a .txt name and a wrong content type is fine.
        client.upload("picture.txt", "text/plain", TestImages.png(100, 100)).andExpect(status().isCreated());
    }

    @Test
    void anotherUsersPhotoIs404ForEveryEndpoint() throws Exception {
        TestClient ann = signedInClient("ann");
        long photoId = uploadJpeg(ann, "ann.jpg");
        long detectionId = detectionIdOf(ann, photoId);
        TestClient bob = signedInClient("bob");

        String notFound = "We couldn't find that photo.";
        bob.get("/api/photos/" + photoId).andExpect(status().isNotFound()).andExpect(jsonPath("$.detail").value(notFound));
        bob.get("/api/photos/" + photoId + "/file").andExpect(status().isNotFound());
        bob.get("/api/photos/" + photoId + "/thumb").andExpect(status().isNotFound());
        bob.post("/api/photos/" + photoId + "/classify", null).andExpect(status().isNotFound());
        bob.delete("/api/photos/" + photoId).andExpect(status().isNotFound());
        bob.patch("/api/detections/" + detectionId, java.util.Map.of("action", "confirm"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.detail").value("We couldn't find that bird on your photo."));
        bob.get("/api/photos").andExpect(jsonPath("$.total").value(0));

        // And it is all still there for the owner.
        ann.get("/api/photos/" + photoId).andExpect(status().isOk());
        ann.get("/api/photos/999999").andExpect(status().isNotFound());
    }

    @Test
    void fileAndThumbnail() throws Exception {
        TestClient client = signedInClient("ann");
        byte[] original = TestImages.jpeg(1200, 800);
        long id = json.readTree(client.upload("big.jpg", "image/jpeg", original).andReturn().getResponse().getContentAsString())
                .get("id").asLong();

        client.get("/api/photos/" + id + "/file")
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.IMAGE_JPEG))
                .andExpect(header().string("Cache-Control", "private, max-age=3600"))
                .andExpect(content().bytes(original));

        client.get("/api/photos/" + id + "/thumb")
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.IMAGE_JPEG))
                .andExpect(header().string("Cache-Control", "private, max-age=3600"));
        BufferedImage thumb = ImageIO.read(new ByteArrayInputStream(client.getBytes("/api/photos/" + id + "/thumb")));
        assertEquals(400, thumb.getWidth());
        assertEquals(267, thumb.getHeight());

        // Generated once and kept: the path is stored after the first request.
        String thumbPath = jdbc.queryForObject("select thumb_path from photo where id = ?", String.class, id);
        assertTrue(java.nio.file.Files.exists(java.nio.file.Path.of("build/test-uploads").resolve(thumbPath)));
    }

    @Test
    void makingAThumbnailKeepsAStatusChangeMadeMeanwhile() throws Exception {
        // A folder upload asks for thumbnails while their photos are still being classified.
        // Classification finishing during the thumbnail request must not be undone by it.
        TestClient client = signedInClient("ann");
        model.failFromNowOn();
        long id = uploadJpeg(client, "a.jpg");
        doAnswer(invocation -> {
            jdbc.update("update photo set status = 'CLASSIFIED', model_version = 'test' where id = ?", id);
            return invocation.callRealMethod();
        }).when(thumbnailMaker).make(any(), anyInt());

        client.get("/api/photos/" + id + "/thumb").andExpect(status().isOk());

        assertEquals("CLASSIFIED", jdbc.queryForObject("select status from photo where id = ?", String.class, id));
        assertEquals("test", jdbc.queryForObject("select model_version from photo where id = ?", String.class, id));
    }

    @Test
    void thumbnailIsTurnedUprightByTheExifOrientation() throws Exception {
        TestClient client = signedInClient("ann");
        byte[] sideways = TestImages.jpegWithExif(600, 300, 6, "Cam", "Cam 1", "2027:01:18 07:41:12");
        long id = json.readTree(client.upload("s.jpg", "image/jpeg", sideways).andReturn().getResponse().getContentAsString())
                .get("id").asLong();

        BufferedImage thumb = ImageIO.read(new ByteArrayInputStream(client.getBytes("/api/photos/" + id + "/thumb")));
        assertEquals(200, thumb.getWidth());
        assertEquals(400, thumb.getHeight());
    }

    @Test
    void smallPngThumbnailIsNotEnlarged() throws Exception {
        TestClient client = signedInClient("ann");
        long id = json.readTree(client.upload("p.png", "image/png", TestImages.png(100, 50)).andReturn().getResponse().getContentAsString())
                .get("id").asLong();
        client.get("/api/photos/" + id + "/file").andExpect(content().contentType(MediaType.IMAGE_PNG));
        BufferedImage thumb = ImageIO.read(new ByteArrayInputStream(client.getBytes("/api/photos/" + id + "/thumb")));
        assertEquals(100, thumb.getWidth());
    }

    @Test
    void deleteRemovesPhotoFilesDetectionsAndSightings() throws Exception {
        TestClient client = signedInClient("ann");
        long photoId = uploadJpeg(client, "a.jpg");
        long detectionId = detectionIdOf(client, photoId);
        client.patch("/api/detections/" + detectionId, java.util.Map.of("action", "confirm")).andExpect(status().isOk());
        client.get("/api/photos/" + photoId + "/thumb").andExpect(status().isOk());
        String filePath = jdbc.queryForObject("select file_path from photo where id = ?", String.class, photoId);
        assertTrue(java.nio.file.Files.exists(java.nio.file.Path.of("build/test-uploads").resolve(filePath)));

        client.delete("/api/photos/" + photoId).andExpect(status().isNoContent());

        client.get("/api/photos/" + photoId).andExpect(status().isNotFound());
        assertEquals(0, jdbc.queryForObject("select count(*) from detection", Integer.class));
        assertEquals(0, jdbc.queryForObject("select count(*) from sighting", Integer.class));
        assertTrue(!java.nio.file.Files.exists(java.nio.file.Path.of("build/test-uploads").resolve(filePath)));
        client.get("/api/sightings").andExpect(jsonPath("$.items", hasSize(0)));
    }

    @Test
    void listFiltersByShowAndSpecies() throws Exception {
        TestClient client = signedInClient("ann");

        model.answerWith(StubModelClient.response(StubModelClient.blueJay())); // the model is unsure
        long reviewPhoto = uploadJpeg(client, "review.jpg");
        model.reset();
        long surePhoto = uploadJpeg(client, "sure.jpg");                      // a robin, no doubt, not reviewed
        long spottedPhoto = uploadJpeg(client, "spotted.jpg");
        client.patch("/api/detections/" + detectionIdOf(client, spottedPhoto), java.util.Map.of("action", "confirm"));
        model.answerWith(StubModelClient.response());                         // no bird
        long noBirdPhoto = uploadJpeg(client, "nobird.jpg");
        model.reset();
        long rejectedPhoto = uploadJpeg(client, "rejected.jpg");
        client.patch("/api/detections/" + detectionIdOf(client, rejectedPhoto), java.util.Map.of("action", "reject"));
        model.failFromNowOn();
        long failedPhoto = uploadJpeg(client, "failed.jpg");

        assertEquals(java.util.List.of(failedPhoto, rejectedPhoto, noBirdPhoto, spottedPhoto, surePhoto, reviewPhoto), ids(client, ""));
        assertEquals(java.util.List.of(reviewPhoto), ids(client, "?show=review"));
        assertEquals(java.util.List.of(spottedPhoto, surePhoto), ids(client, "?show=spotted"));
        // nobird: CLASSIFIED and no bird that is not rejected (a failed photo does not count)
        assertEquals(java.util.List.of(rejectedPhoto, noBirdPhoto), ids(client, "?show=nobird"));
        assertEquals(java.util.List.of(spottedPhoto, surePhoto), ids(client, "?species=turdus_migratorius"));
        assertEquals(java.util.List.of(reviewPhoto), ids(client, "?species=cyanocitta_cristata"));
        assertEquals(java.util.List.of(spottedPhoto, surePhoto), ids(client, "?show=spotted&species=turdus_migratorius"));
        assertEquals(java.util.List.of(), ids(client, "?show=review&species=turdus_migratorius"));

        client.get("/api/photos?show=bogus").andExpect(status().isBadRequest());
    }

    @Test
    void summaryDescribesTheLeadBird() throws Exception {
        TestClient client = signedInClient("ann");
        model.answerWith(StubModelClient.response(StubModelClient.blueJay(), StubModelClient.robin()));
        long id = uploadJpeg(client, "two.jpg");
        long first = detectionIdOf(client, id);

        client.get("/api/photos")
                .andExpect(jsonPath("$.items[0].bird_count").value(2))
                .andExpect(jsonPath("$.items[0].common_name").value("Blue Jay"))
                .andExpect(jsonPath("$.items[0].species_id").value("cyanocitta_cristata"))
                .andExpect(jsonPath("$.items[0].review_status").value("UNREVIEWED"))
                .andExpect(jsonPath("$.items[0].status").value("CLASSIFIED"));

        // Rejecting the first bird makes the second one the lead bird.
        client.patch("/api/detections/" + first, java.util.Map.of("action", "reject"));
        client.get("/api/photos")
                .andExpect(jsonPath("$.items[0].bird_count").value(1))
                .andExpect(jsonPath("$.items[0].common_name").value("American Robin"));

        // A confirmed lead bird shows its confirmed species.
        client.patch("/api/detections/" + (first + 1), java.util.Map.of("action", "correct", "species", "cardinalis_cardinalis"));
        client.get("/api/photos")
                .andExpect(jsonPath("$.items[0].species_id").value("cardinalis_cardinalis"))
                .andExpect(jsonPath("$.items[0].review_status").value("CORRECTED"))
                .andExpect(jsonPath("$.items[0].colors.primary").isArray());
    }

    @Test
    void summaryOfAFailedPhotoHasNullLeadBird() throws Exception {
        TestClient client = signedInClient("ann");
        model.failFromNowOn();
        uploadJpeg(client, "x.jpg");
        client.get("/api/photos")
                .andExpect(jsonPath("$.items[0].status").value("FAILED"))
                .andExpect(jsonPath("$.items[0].bird_count").value(0))
                .andExpect(jsonPath("$.items[0].common_name").value(nullValue()))
                .andExpect(jsonPath("$.items[0].species_id").value(nullValue()))
                .andExpect(jsonPath("$.items[0].colors").value(nullValue()))
                .andExpect(jsonPath("$.items[0].review_status").value(nullValue()));
    }

    @Test
    void listPagesWithCursor() throws Exception {
        TestClient client = signedInClient("ann");
        for (int i = 0; i < 5; i++) {
            uploadJpeg(client, "p" + i + ".jpg");
        }
        client.get("/api/photos?limit=2")
                .andExpect(jsonPath("$.items", hasSize(2)))
                .andExpect(jsonPath("$.total").value(5))
                .andExpect(jsonPath("$.next_cursor").value("2"));
        client.get("/api/photos?limit=2&cursor=2")
                .andExpect(jsonPath("$.items[0].original_name").value("p2.jpg"))
                .andExpect(jsonPath("$.next_cursor").value("4"));
        client.get("/api/photos?limit=2&cursor=4")
                .andExpect(jsonPath("$.items", hasSize(1)))
                .andExpect(jsonPath("$.next_cursor").value(nullValue()));

        client.get("/api/photos?cursor=abc").andExpect(status().isBadRequest());
        client.get("/api/photos?cursor=-1").andExpect(status().isBadRequest());
        client.get("/api/photos?limit=201").andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fields[0].field").value("limit"));
        client.get("/api/photos?limit=0").andExpect(status().isBadRequest());
    }

    // ---- review -------------------------------------------------------------------------------

    @Test
    void anUnsureBirdCountsOnlyWhileConfirmed() throws Exception {
        TestClient client = signedInClient("ann");
        model.answerWith(StubModelClient.response(StubModelClient.blueJay()));
        long photoId = uploadJpeg(client, "a.jpg");
        long detectionId = detectionIdOf(client, photoId);

        client.get("/api/sightings").andExpect(jsonPath("$.items", hasSize(0)));

        client.patch("/api/detections/" + detectionId, java.util.Map.of("action", "confirm"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.review_status").value("CONFIRMED"))
                .andExpect(jsonPath("$.confirmed_species").value("cyanocitta_cristata"))
                .andExpect(jsonPath("$.confirmed.common_name").value("Blue Jay"))
                .andExpect(jsonPath("$.confirmed.scientific_name").value("Cyanocitta cristata"));

        client.get("/api/sightings")
                .andExpect(jsonPath("$.items", hasSize(1)))
                .andExpect(jsonPath("$.items[0].species_id").value("cyanocitta_cristata"))
                .andExpect(jsonPath("$.items[0].name").value("Blue Jay"))
                .andExpect(jsonPath("$.items[0].count").value(1))
                .andExpect(jsonPath("$.items[0].manual_count").value(0));

        // Confirming twice does not make two sightings.
        client.patch("/api/detections/" + detectionId, java.util.Map.of("action", "confirm"));
        client.get("/api/sightings").andExpect(jsonPath("$.items[0].count").value(1));

        client.patch("/api/detections/" + detectionId, java.util.Map.of("action", "undo"))
                .andExpect(jsonPath("$.review_status").value("UNREVIEWED"))
                .andExpect(jsonPath("$.confirmed_species").value(nullValue()))
                .andExpect(jsonPath("$.confirmed").value(nullValue()));
        client.get("/api/sightings").andExpect(jsonPath("$.items", hasSize(0)));
    }

    @Test
    void sightingFromAPhotoUsesTakenAtOtherwiseUploadTime() throws Exception {
        TestClient client = signedInClient("ann");
        long withExif = json.readTree(client.upload("c.jpg", "image/jpeg",
                        TestImages.jpegWithExif(300, 200, 1, "Cam", "Cam 1", "2027:01:18 07:41:12"))
                .andReturn().getResponse().getContentAsString()).get("id").asLong();
        client.patch("/api/detections/" + detectionIdOf(client, withExif), java.util.Map.of("action", "confirm"));

        client.get("/api/sightings").andExpect(jsonPath("$.items[0].last_seen").value("2027-01-18T07:41:12Z"));
    }

    @Test
    void correctWithASpeciesThatIsNotInTop() throws Exception {
        TestClient client = signedInClient("ann");
        long detectionId = detectionIdOf(client, uploadJpeg(client, "a.jpg"));

        client.patch("/api/detections/" + detectionId, java.util.Map.of("action", "correct", "species", "Cardinalis_Cardinalis"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.review_status").value("CORRECTED"))
                .andExpect(jsonPath("$.confirmed_species").value("cardinalis_cardinalis"))
                .andExpect(jsonPath("$.confirmed.common_name").value("Northern Cardinal"));
        client.get("/api/sightings")
                .andExpect(jsonPath("$.items", hasSize(1)))
                .andExpect(jsonPath("$.items[0].species_id").value("cardinalis_cardinalis"));

        // Correcting again replaces the sighting, it does not add one.
        client.patch("/api/detections/" + detectionId, java.util.Map.of("action", "correct", "species", "cyanocitta_cristata"));
        client.get("/api/sightings")
                .andExpect(jsonPath("$.items", hasSize(1)))
                .andExpect(jsonPath("$.items[0].species_id").value("cyanocitta_cristata"));
    }

    @Test
    void correctToTheBestGuessIsAConfirmation() throws Exception {
        TestClient client = signedInClient("ann");
        long detectionId = detectionIdOf(client, uploadJpeg(client, "a.jpg"));
        client.patch("/api/detections/" + detectionId, java.util.Map.of("action", "correct", "species", "turdus_migratorius"))
                .andExpect(jsonPath("$.review_status").value("CONFIRMED"));
    }

    @Test
    void aBirdThatIsTooBlurryCountsNowhereAndCanComeBack() throws Exception {
        TestClient client = signedInClient("ann");
        model.answerWith(StubModelClient.response(StubModelClient.blueJay(), StubModelClient.robin()));
        long photo = uploadJpeg(client, "two.jpg");
        long jay = detectionIdOf(client, photo);
        client.patch("/api/detections/" + (jay + 1), java.util.Map.of("action", "blurry"))
                .andExpect(jsonPath("$.review_status").value("TOO_BLURRY"))
                .andExpect(jsonPath("$.confirmed_species").value(nullValue()));
        client.get("/api/sightings").andExpect(jsonPath("$.items", hasSize(0)));
        client.get("/api/photos/species").andExpect(jsonPath("$.items", hasSize(1)));
        client.get("/api/photos").andExpect(jsonPath("$.items[0].birds", hasSize(1))).andExpect(jsonPath("$.items[0].too_blurry").value(1));
        assertEquals(java.util.List.of(), ids(client, "?species=turdus_migratorius"));
        assertEquals(java.util.List.of(), ids(client, "?q=robin"));
        assertEquals(java.util.List.of(photo), ids(client, "?show=review")); // the jay still waits

        client.patch("/api/detections/" + jay, java.util.Map.of("action", "blurry"));
        client.get("/api/detections/waiting?list=automatic").andExpect(jsonPath("$.total").value(0));
        assertEquals(java.util.List.of(), ids(client, "?show=review"));
        assertEquals(java.util.List.of(), ids(client, "?show=spotted"));
        assertEquals(java.util.List.of(photo), ids(client, "?show=nobird"));
        client.get("/api/photos/" + photo).andExpect(jsonPath("$.detections", hasSize(2)));

        client.patch("/api/detections/" + (jay + 1), java.util.Map.of("action", "undo"));
        client.get("/api/sightings").andExpect(jsonPath("$.items", hasSize(1)));
    }

    @Test
    void aBirdThatIsTooBlurryCanStillGetAName() throws Exception {
        TestClient client = signedInClient("ann");
        long photo = uploadJpeg(client, "a.jpg");
        String bird = "/api/detections/" + detectionIdOf(client, photo);
        client.patch(bird, java.util.Map.of("action", "blurry"));
        client.patch(bird, java.util.Map.of("action", "correct", "species", "cardinalis_cardinalis"))
                .andExpect(jsonPath("$.review_status").value("CORRECTED"));
        client.get("/api/sightings").andExpect(jsonPath("$.items", hasSize(1)))
                .andExpect(jsonPath("$.items[0].species_id").value("cardinalis_cardinalis"));
        assertEquals(java.util.List.of(photo), ids(client, "?species=cardinalis_cardinalis"));
    }

    @Test
    void rejectRemovesTheSighting() throws Exception {
        TestClient client = signedInClient("ann");
        long detectionId = detectionIdOf(client, uploadJpeg(client, "a.jpg"));
        client.patch("/api/detections/" + detectionId, java.util.Map.of("action", "confirm"));

        client.patch("/api/detections/" + detectionId, java.util.Map.of("action", "reject"))
                .andExpect(jsonPath("$.review_status").value("REJECTED"))
                .andExpect(jsonPath("$.confirmed_species").value(nullValue()));
        client.get("/api/sightings").andExpect(jsonPath("$.items", hasSize(0)));
    }

    @Test
    void reviewErrors() throws Exception {
        TestClient client = signedInClient("ann");
        long detectionId = detectionIdOf(client, uploadJpeg(client, "a.jpg"));
        String url = "/api/detections/" + detectionId;

        client.patch(url, java.util.Map.of("action", "dance")).andExpect(status().isBadRequest());
        client.patch(url, java.util.Map.of("action", "correct")).andExpect(status().isBadRequest());
        client.patch(url, java.util.Map.of("action", "correct", "species", "no_such_bird")).andExpect(status().isBadRequest());
        client.patch(url, java.util.Map.of("other", "x")).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fields[0].field").value("action"));
        client.patch("/api/detections/999999", java.util.Map.of("action", "confirm")).andExpect(status().isNotFound());

        // A best guess that is not in the species table cannot be confirmed.
        model.answerWith(StubModelClient.response(StubModelClient.unknownBird()));
        long unknown = detectionIdOf(client, uploadJpeg(client, "b.jpg"));
        client.patch("/api/detections/" + unknown, java.util.Map.of("action", "confirm"))
                .andExpect(status().isBadRequest());
        // Only the unsure bird waits for a review; the confident one in a.jpg does not.
        client.get("/api/photos?show=review").andExpect(jsonPath("$.items", hasSize(1)))
                .andExpect(jsonPath("$.items[0].original_name").value("b.jpg"));
    }

    // ---- helpers --------------------------------------------------------------------------------

    private java.util.List<Long> ids(TestClient client, String query) throws Exception {
        String body = client.get("/api/photos" + query).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        java.util.List<Long> ids = new java.util.ArrayList<>();
        for (JsonNode item : json.readTree(body).get("items")) {
            ids.add(item.get("id").asLong());
        }
        return ids;
    }

    private long detectionIdOf(TestClient client, long photoId) throws Exception {
        String body = client.get("/api/photos/" + photoId).andReturn().getResponse().getContentAsString();
        return json.readTree(body).get("detections").get(0).get("id").asLong();
    }

    // ---- tags, search and order ------------------------------------------------------------------

    @Test
    void aSureBirdCountsAsSeenUntilTheUserSaysOtherwise() throws Exception {
        TestClient client = signedInClient("ann");
        long detectionId = detectionIdOf(client, uploadJpeg(client, "a.jpg"));
        client.get("/api/sightings").andExpect(jsonPath("$.items[0].species_id").value("turdus_migratorius"));

        client.patch("/api/detections/" + detectionId, java.util.Map.of("action", "reject"));
        client.get("/api/sightings").andExpect(jsonPath("$.items", hasSize(0)));
        client.patch("/api/detections/" + detectionId, java.util.Map.of("action", "undo"));
        client.get("/api/sightings").andExpect(jsonPath("$.items[0].count").value(1));
    }

    @Test
    void everyBirdOfAPhotoIsATagThatCanBeSearched() throws Exception {
        TestClient client = signedInClient("ann");
        model.answerWith(StubModelClient.response(StubModelClient.robin(), StubModelClient.blueJay()));
        long both = uploadJpeg(client, "both.jpg");
        model.reset();
        long robin = uploadJpeg(client, "robin.jpg");

        client.get("/api/photos?species=cyanocitta_cristata")
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.items[0].birds", hasSize(2)))
                .andExpect(jsonPath("$.items[0].birds[1].name").value("Blue Jay"))
                .andExpect(jsonPath("$.items[0].birds[1].box.x1").value(210))
                .andExpect(jsonPath("$.items[0].width").value(400));
        client.get("/api/photos/species")
                .andExpect(jsonPath("$.items", hasSize(2)))
                .andExpect(jsonPath("$.items[0].name").value("American Robin"))
                .andExpect(jsonPath("$.items[0].photo_count").value(2));
        assertEquals(java.util.List.of(both), ids(client, "?q=blue-jays"));
        assertEquals(java.util.List.of(robin, both), ids(client, "?q=AMERICAN rob"));
        assertEquals(java.util.List.of(both), ids(client, "?q=both.jpg"));

        // A corrected bird is found under its new name only.
        client.patch("/api/detections/" + detectionIdOf(client, robin), java.util.Map.of("action", "correct", "species", "cardinalis_cardinalis"));
        assertEquals(java.util.List.of(robin), ids(client, "?q=cardinal"));
        assertEquals(java.util.List.of(both), ids(client, "?species=turdus_migratorius"));
    }

    @Test
    void photosSortByDateTakenAndByPlace() throws Exception {
        TestClient client = signedInClient("ann");
        String[][] photos = {{"2027:03:01 08:00:00", "Toronto, Ontario, Canada"}, {"2025:03:01 08:00:00", "Boston, Massachusetts, USA"}, {"2026:03:01 08:00:00", ""}};
        for (String[] p : photos) {
            client.uploadWith(p[0].substring(0, 4) + ".jpg", TestImages.jpegWithExif(300, 200, 1, "C", "C", p[0]), "place", p[1])
                    .andExpect(status().isCreated());
        }
        assertEquals(java.util.List.of(1L, 3L, 2L), ids(client, "?sort=newest"));
        assertEquals(java.util.List.of(2L, 3L, 1L), ids(client, "?sort=oldest"));
        assertEquals(java.util.List.of(2L, 1L, 3L), ids(client, "?sort=place")); // Boston, Toronto, unknown
        assertEquals(java.util.List.of(1L), ids(client, "?q=toronto"));
        client.get("/api/photos?sort=bogus").andExpect(status().isBadRequest());
    }

    // ---- place -----------------------------------------------------------------------------------

    @Test
    void thePlaceIsSentToTheModelAndCanBeChanged() throws Exception {
        TestClient client = signedInClient("ann");
        client.uploadWith("a.jpg", TestImages.jpeg(300, 200), "place", "Toronto, Ontario, Canada")
                .andExpect(jsonPath("$.place").value("Toronto, Ontario, Canada"));
        assertEquals(43.7, model.lastPlace().latitude(), 0.1);

        // A new place makes the model look again; its new answer replaces the old one.
        model.answerWith(StubModelClient.response(StubModelClient.blueJay()));
        client.patch("/api/photos/1", java.util.Map.of("place", "Boston, Massachusetts, USA"))
                .andExpect(jsonPath("$.place").value("Boston, Massachusetts, USA"))
                .andExpect(jsonPath("$.detections", hasSize(1)))
                .andExpect(jsonPath("$.detections[0].species_id").value("cyanocitta_cristata"));

        // Once reviewed, the birds stay as they are.
        client.patch("/api/detections/" + detectionIdOf(client, 1), java.util.Map.of("action", "confirm"));
        model.reset();
        client.patch("/api/photos/1", java.util.Map.of("place", "Toronto, Ontario, Canada"))
                .andExpect(jsonPath("$.detections[0].confirmed_species").value("cyanocitta_cristata"));

        client.patch("/api/photos/1", java.util.Map.of("place", "Atlantis")).andExpect(status().isBadRequest());
        signedInClient("bob").patch("/api/photos/1", java.util.Map.of("place", "Boston, Massachusetts, USA")).andExpect(status().isNotFound());
        client.get("/api/places?q=st johns").andExpect(jsonPath("$.items[0].name").value("St. John's, Newfoundland and Labrador, Canada"));
    }

    @Test
    void aModelFailureWhileChangingThePlaceKeepsTheBirds() throws Exception {
        TestClient client = signedInClient("ann");
        long id = uploadJpeg(client, "a.jpg");
        model.failFromNowOn();
        client.patch("/api/photos/" + id, java.util.Map.of("place", "Boston, Massachusetts, USA"))
                .andExpect(jsonPath("$.status").value("CLASSIFIED"))
                .andExpect(jsonPath("$.detections", hasSize(1)));
    }

    // ---- the same photo twice ----------------------------------------------------------------------

    @Test
    void theSameFileTwiceIsRefusedUnlessTheUserWantsBoth() throws Exception {
        TestClient ann = signedInClient("ann");
        byte[] photo = TestImages.jpeg(310, 200);
        ann.uploadWith("a.jpg", photo).andExpect(status().isCreated());
        ann.uploadWith("copy of a.jpg", photo)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.detail").value("You already have this photo."))
                .andExpect(jsonPath("$.photo_id").value(1));
        ann.uploadWith("a.jpg", photo, "keep_duplicate", "true").andExpect(status().isCreated());
        signedInClient("bob").uploadWith("a.jpg", photo).andExpect(status().isCreated()); // another user's photo is not a copy
    }

    @Test
    void theAppCanAskHowManyPhotosToSendAtOnce() throws Exception {
        TestClient ann = signedInClient("ann");
        ann.get("/api/photos/limits").andExpect(status().isOk()).andExpect(jsonPath("$.photos_at_once").value(6));
        model.failFromNowOn();
        ann.get("/api/photos/limits").andExpect(status().isServiceUnavailable());
    }

    @Test
    void theReviewQueueHasEveryUnsureBirdWithACropOfThePhoto() throws Exception {
        TestClient ann = signedInClient("ann");
        uploadJpeg(ann, "sure.jpg");
        model.answerWith(StubModelClient.response(StubModelClient.robin(), StubModelClient.blueJay(), StubModelClient.unknownBird()));
        long photo = uploadJpeg(ann, "mixed.jpg");

        ann.get("/api/photos/counts").andExpect(status().isOk())
                .andExpect(jsonPath("$.all").value(2)).andExpect(jsonPath("$.review").value(1))
                .andExpect(jsonPath("$.spotted").value(2)).andExpect(jsonPath("$.nobird").value(0));
        ann.get("/api/detections/counts").andExpect(jsonPath("$.to_review").value(2)).andExpect(jsonPath("$.automatic").value(2));
        MvcResult queue = ann.get("/api/detections/waiting").andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(2)).andExpect(jsonPath("$.items", hasSize(2)))
                .andExpect(jsonPath("$.items[0].original_name").value("mixed.jpg"))
                .andExpect(jsonPath("$.items[0].detection.photo_id").value(photo))
                .andExpect(jsonPath("$.items[0].detection.top[0].common_name").value("Blue Jay"))
                .andExpect(jsonPath("$.items[0].detection.top[0].photo.url").isString())
                .andExpect(jsonPath("$.items[0].crop.x2").isNumber()).andReturn();
        // The birds the model was sure about have a list of their own.
        ann.get("/api/detections/waiting?list=automatic").andExpect(jsonPath("$.total").value(2))
                .andExpect(jsonPath("$.items[0].detection.needs_review").value(false));
        long jay = json.readTree(queue.getResponse().getContentAsString()).at("/items/0/detection/id").asLong();

        ann.get("/api/detections/" + jay + "/crop").andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.IMAGE_JPEG));
        assertTrue(ImageIO.read(new ByteArrayInputStream(ann.getBytes("/api/detections/" + jay + "/crop"))).getWidth() > 100);

        ann.patch("/api/detections/" + jay, java.util.Map.of("action", "confirm")).andExpect(status().isOk());
        ann.get("/api/detections/waiting?limit=1").andExpect(jsonPath("$.total").value(1));

        TestClient bob = signedInClient("bob");
        bob.get("/api/detections/waiting").andExpect(jsonPath("$.total").value(0));
        bob.get("/api/detections/" + jay + "/crop").andExpect(status().isNotFound());
    }

    @Test
    void theReviewCanShowTheBirdsOfOneDay() throws Exception {
        TestClient ann = signedInClient("ann");
        model.answerWith(StubModelClient.response(StubModelClient.robin(), StubModelClient.blueJay()));
        long old = uploadJpeg(ann, "old.jpg");
        long late = uploadJpeg(ann, "late.jpg");
        jdbc.update("update photo set uploaded_at = '2026-12-26T15:00:00Z' where id = ?", old);
        jdbc.update("update photo set uploaded_at = '2026-12-28T02:00:00Z' where id = ?", late); // the 27th in Toronto

        ann.get("/api/detections/waiting/days?zone=America/Toronto").andExpect(status().isOk())
                .andExpect(jsonPath("$.items", hasSize(2)))
                .andExpect(jsonPath("$.items[0].day").value("2026-12-27")).andExpect(jsonPath("$.items[0].birds").value(1))
                .andExpect(jsonPath("$.items[1].day").value("2026-12-26"));
        ann.get("/api/detections/waiting/days").andExpect(jsonPath("$.items[0].day").value("2026-12-28"))
                .andExpect(jsonPath("$.items[0].birds").value(1));
        ann.get("/api/detections/waiting?day=2026-12-27&zone=America/Toronto").andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.items[0].original_name").value("late.jpg"))
                .andExpect(jsonPath("$.items[0].uploaded_at").value("2026-12-28T02:00:00Z"));
        ann.get("/api/detections/waiting?day=2026-12-27&zone=UTC").andExpect(jsonPath("$.total").value(0));
        ann.get("/api/detections/waiting").andExpect(jsonPath("$.total").value(2));
        ann.get("/api/detections/waiting?day=soon").andExpect(status().isBadRequest());
        ann.get("/api/detections/waiting?zone=Nowhere/Land").andExpect(status().isBadRequest());
    }

    @Test
    void rawAndJpegOfOneShotAreOnePhoto() throws Exception {
        TestClient ann = signedInClient("ann");
        String second = "2026:12:03 14:47:08";
        byte[] jpeg = TestImages.jpegWithExif(400, 300, 1, "FUJIFILM", "X-S20", second);
        byte[] fromRaw = TestImages.jpegWithExif(200, 150, 1, "FUJIFILM", "X-S20", second);
        byte[] later = TestImages.jpegWithExif(200, 150, 1, "FUJIFILM", "X-S20", "2026:12:03 14:47:09");
        ann.upload("DSCF1.JPG", "image/jpeg", jpeg).andExpect(status().isCreated());
        ann.upload("dscf1.RAF", "image/jpeg", fromRaw).andExpect(status().isConflict())
                .andExpect(jsonPath("$.photo_id").isNumber());
        ann.upload("DSCF2.RAF", "image/jpeg", fromRaw).andExpect(status().isCreated()); // the next one of a burst
        ann.upload("DSCF2.JPG", "image/jpeg", TestImages.jpegWithExif(410, 300, 1, "FUJIFILM", "X-S20", second))
                .andExpect(status().isConflict()); // the other way round
        ann.upload("DSCF1.RAF", "image/jpeg", later).andExpect(status().isCreated()); // the number started again
        ann.get("/api/photos").andExpect(jsonPath("$.total").value(3));
    }

    @Test
    void theListHasPageNumbers() throws Exception {
        TestClient client = signedInClient("ann");
        for (int i = 0; i < 3; i++) uploadJpeg(client, i + ".jpg");
        client.get("/api/photos?limit=2&page=2").andExpect(jsonPath("$.items", hasSize(1))).andExpect(jsonPath("$.total").value(3));
        client.get("/api/photos?page=0").andExpect(status().isBadRequest());
    }

    @Test
    void twoRequestsForANewThumbnailLeaveOneFile() throws Exception {
        TestClient client = signedInClient("ann");
        long id = uploadJpeg(client, "a.jpg");
        long before = thumbnailsNextTo(id);
        // While the first request makes the thumbnail, a second one comes in and finishes.
        doAnswer(call -> {
            doAnswer(org.mockito.Answers.CALLS_REAL_METHODS).when(thumbnailMaker).make(any(), anyInt());
            client.get("/api/photos/" + id + "/thumb").andExpect(status().isOk());
            return call.callRealMethod();
        }).when(thumbnailMaker).make(any(), anyInt());
        client.get("/api/photos/" + id + "/thumb").andExpect(status().isOk());

        assertEquals(before + 1, thumbnailsNextTo(id));
        assertTrue(storage.exists(photoRows.findById(id).orElseThrow().getThumbPath()));
    }

    private long thumbnailsNextTo(long photoId) throws Exception {
        var folder = storage.resolve(photoRows.findById(photoId).orElseThrow().getFilePath()).getParent();
        try (var files = java.nio.file.Files.list(folder)) {
            return files.filter(file -> file.getFileName().toString().endsWith("-thumb.jpg")).count();
        }
    }

    // ---- photos of the same bird -----------------------------------------------------------------

    private static java.util.Map<String, Object> photoIds(Long... ids) {
        return java.util.Map.of("photo_ids", java.util.List.of(ids));
    }

    @Test
    void photosOfTheSameBirdCountAsOneSighting() throws Exception {
        TestClient client = signedInClient("ann");
        long a = uploadJpeg(client, "a.jpg"), b = uploadJpeg(client, "b.jpg"), c = uploadJpeg(client, "c.jpg");
        client.post("/api/sightings", java.util.Map.of("species_id", "turdus_migratorius"));
        client.get("/api/sightings").andExpect(jsonPath("$.items[0].count").value(4));

        client.post("/api/photos/group", photoIds(a, b)).andExpect(status().isOk());
        client.get("/api/sightings").andExpect(jsonPath("$.items[0].count").value(3)).andExpect(jsonPath("$.items[0].manual_count").value(1));
        client.get("/api/photos?sort=uploaded").andExpect(jsonPath("$.items[0].group_size").value(1))
                .andExpect(jsonPath("$.items[1].group_size").value(2)).andExpect(jsonPath("$.items[2].group_size").value(2));

        // A photo joins the whole group of another one.
        client.post("/api/photos/group", photoIds(b, c)).andExpect(status().isOk());
        client.get("/api/photos").andExpect(jsonPath("$.items[2].group_size").value(3));
        client.get("/api/sightings").andExpect(jsonPath("$.items[0].count").value(2));

        client.delete("/api/photos/" + a).andExpect(status().isNoContent());
        client.get("/api/sightings").andExpect(jsonPath("$.items[0].count").value(2));
        client.post("/api/photos/ungroup", photoIds(b)).andExpect(status().isOk());
        client.get("/api/photos").andExpect(jsonPath("$.items[0].group_size").value(1));
        client.get("/api/sightings").andExpect(jsonPath("$.items[0].count").value(3));
    }

    @Test
    void aGroupCountsAsManyBirdsAsItsFullestPhoto() throws Exception {
        TestClient client = signedInClient("ann");
        long one = uploadJpeg(client, "one.jpg");
        model.answerWith(StubModelClient.response(StubModelClient.robin(), StubModelClient.robin()));
        long two = uploadJpeg(client, "two.jpg");
        client.post("/api/photos/group", photoIds(one, two)).andExpect(status().isOk());
        client.get("/api/sightings").andExpect(jsonPath("$.items[0].count").value(2));
    }

    @Test
    void aGroupCanGetOneName() throws Exception {
        TestClient client = signedInClient("ann");
        long robin = uploadJpeg(client, "robin.jpg");
        model.answerWith(StubModelClient.response(StubModelClient.blueJay()));
        long jay = uploadJpeg(client, "jay.jpg");
        model.answerWith(StubModelClient.response(StubModelClient.robin(), StubModelClient.blueJay()));
        long both = uploadJpeg(client, "both.jpg");

        client.post("/api/photos/group", java.util.Map.of("photo_ids", java.util.List.of(robin, jay, both), "species", "cyanocitta_cristata"))
                .andExpect(status().isOk());
        client.get("/api/photos/" + robin).andExpect(jsonPath("$.detections[0].confirmed_species").value("cyanocitta_cristata"));
        client.get("/api/photos/" + jay).andExpect(jsonPath("$.detections[0].review_status").value("CONFIRMED"));
        client.get("/api/photos/" + both).andExpect(jsonPath("$.detections[0].review_status").value("UNREVIEWED"));
        client.get("/api/sightings").andExpect(jsonPath("$.items", hasSize(2)))
                .andExpect(jsonPath("$.items[?(@.species_id == 'cyanocitta_cristata')].count").value(1));

        // An unknown name changes nothing, not even the group.
        long other = uploadJpeg(client, "other.jpg");
        client.post("/api/photos/group", java.util.Map.of("photo_ids", java.util.List.of(robin, other), "species", "no_such_bird"))
                .andExpect(status().isBadRequest());
        client.get("/api/photos").andExpect(jsonPath("$.items[0].group_size").value(1));
    }

    @Test
    void onlyOwnPhotosCanBeGrouped() throws Exception {
        TestClient ann = signedInClient("ann");
        long first = uploadJpeg(ann, "a.jpg"), second = uploadJpeg(ann, "b.jpg");
        TestClient bob = signedInClient("bob");
        long bobs = uploadJpeg(bob, "c.jpg");
        bob.post("/api/photos/group", photoIds(bobs, first)).andExpect(status().isNotFound());
        bob.post("/api/photos/ungroup", photoIds(first)).andExpect(status().isNotFound());
        ann.post("/api/photos/group", photoIds(first, first)).andExpect(status().isBadRequest());
        ann.post("/api/photos/group", java.util.Map.of("photo_ids", java.util.List.of())).andExpect(status().isBadRequest());
        ann.post("/api/photos/group", photoIds(first, second)).andExpect(status().isOk());
    }
}
