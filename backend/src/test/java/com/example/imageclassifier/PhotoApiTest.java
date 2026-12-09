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
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MvcResult;
import tools.jackson.databind.JsonNode;

class PhotoApiTest extends ApiTestBase {

    @MockitoSpyBean ThumbnailMaker thumbnailMaker;

    private long uploadJpeg(TestClient client, String name) throws Exception {
        MvcResult result = client.upload(name, "image/jpeg", TestImages.jpeg(300, 200)).andExpect(status().isCreated()).andReturn();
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

        long reviewPhoto = uploadJpeg(client, "review.jpg");                  // one UNREVIEWED robin
        long spottedPhoto = uploadJpeg(client, "spotted.jpg");
        client.patch("/api/detections/" + detectionIdOf(client, spottedPhoto), java.util.Map.of("action", "confirm"));
        model.answerWith(StubModelClient.response());                         // no bird
        long noBirdPhoto = uploadJpeg(client, "nobird.jpg");
        model.reset();
        long rejectedPhoto = uploadJpeg(client, "rejected.jpg");
        client.patch("/api/detections/" + detectionIdOf(client, rejectedPhoto), java.util.Map.of("action", "reject"));
        model.failFromNowOn();
        long failedPhoto = uploadJpeg(client, "failed.jpg");

        assertEquals(java.util.List.of(failedPhoto, rejectedPhoto, noBirdPhoto, spottedPhoto, reviewPhoto), ids(client, ""));
        assertEquals(java.util.List.of(reviewPhoto), ids(client, "?show=review"));
        assertEquals(java.util.List.of(spottedPhoto), ids(client, "?show=spotted"));
        // nobird: CLASSIFIED and no bird that is not rejected (a failed photo does not count)
        assertEquals(java.util.List.of(rejectedPhoto, noBirdPhoto), ids(client, "?show=nobird"));
        assertEquals(java.util.List.of(spottedPhoto), ids(client, "?species=turdus_migratorius"));
        assertEquals(java.util.List.of(), ids(client, "?species=cyanocitta_cristata"));
        assertEquals(java.util.List.of(spottedPhoto), ids(client, "?show=spotted&species=turdus_migratorius"));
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
        client.get("/api/photos?limit=101").andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fields[0].field").value("limit"));
        client.get("/api/photos?limit=0").andExpect(status().isBadRequest());
    }

    // ---- review -------------------------------------------------------------------------------

    @Test
    void confirmCreatesASightingAndUndoRemovesIt() throws Exception {
        TestClient client = signedInClient("ann");
        long photoId = uploadJpeg(client, "a.jpg");
        long detectionId = detectionIdOf(client, photoId);

        client.patch("/api/detections/" + detectionId, java.util.Map.of("action", "confirm"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.review_status").value("CONFIRMED"))
                .andExpect(jsonPath("$.confirmed_species").value("turdus_migratorius"))
                .andExpect(jsonPath("$.confirmed.common_name").value("American Robin"))
                .andExpect(jsonPath("$.confirmed.scientific_name").value("Turdus migratorius"));

        client.get("/api/sightings")
                .andExpect(jsonPath("$.items", hasSize(1)))
                .andExpect(jsonPath("$.items[0].species_id").value("turdus_migratorius"))
                .andExpect(jsonPath("$.items[0].name").value("American Robin"))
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
        client.get("/api/photos?show=review").andExpect(jsonPath("$.items", hasSize(2)));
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
}
