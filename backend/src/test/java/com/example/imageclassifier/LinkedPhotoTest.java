package com.example.imageclassifier;

import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.nullValue;
import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.example.imageclassifier.model.Photo;
import com.example.imageclassifier.repository.DetectionRepository;
import com.example.imageclassifier.repository.PhotoRepository;
import com.example.imageclassifier.service.FileStorage;
import com.example.imageclassifier.support.ApiTestBase;
import com.example.imageclassifier.support.StubModelClient;
import com.example.imageclassifier.support.TestClient;
import com.example.imageclassifier.support.TestImages;
import java.io.ByteArrayInputStream;
import java.util.List;
import java.util.Map;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.MvcResult;

/** Photos that stay in the user's own folder. */
class LinkedPhotoTest extends ApiTestBase {

    @Autowired PhotoRepository photos;
    @Autowired DetectionRepository detections;
    @Autowired FileStorage storage;

    // Lies on its side in the file: 4000 x 3000 there, 3000 x 4000 upright.
    private final byte[] original = TestImages.jpegWithExif(4000, 3000, 6, "FUJIFILM", "X-T5", "2027:01:18 07:41:12");
    private final String hash = FileStorage.sha256(original);

    private long upload(TestClient client) throws Exception {
        MvcResult result = client.upload("bird.jpg", "image/jpeg", original).andExpect(status().isCreated())
                .andExpect(jsonPath("$.linked_sha256").value(nullValue())).andReturn();
        return json.readTree(result.getResponse().getContentAsString()).get("id").asLong();
    }

    private Photo photo(long id) {
        return photos.findById(id).orElseThrow();
    }

    @Test
    void linkingKeepsAPreviewAndTheBirdsAndDeletesTheCopy() throws Exception {
        TestClient ann = signedInClient("ann");
        model.answerWith(StubModelClient.response(StubModelClient.robin(), StubModelClient.blueJay()));
        long id = upload(ann);
        String copy = photo(id).getFilePath();
        long bird = detections.findByPhotoIdInOrderByIdAsc(List.of(id)).get(0).getId();
        byte[] cropBefore = ann.getBytes("/api/detections/" + bird + "/crop");

        ann.post("/api/photos/known", Map.of("sha256", List.of(hash, "0".repeat(64)))).andExpect(status().isOk())
                .andExpect(jsonPath("$.items", hasSize(1))).andExpect(jsonPath("$.items[0].id").value(id))
                .andExpect(jsonPath("$.items[0].linked").value(false));
        ann.post("/api/photos/" + id + "/link", Map.of("sha256", hash)).andExpect(status().isOk())
                .andExpect(jsonPath("$.linked_sha256").value(hash)).andExpect(jsonPath("$.detections", hasSize(2)));

        assertFalse(storage.exists(copy));
        var preview = ImageIO.read(new ByteArrayInputStream(ann.getBytes("/api/photos/" + id + "/file")));
        assertEquals(1200, preview.getWidth()); // upright
        assertEquals(1600, preview.getHeight());
        assertTrue(ann.getBytes("/api/photos/" + id + "/thumb").length > 0);
        assertArrayEquals(cropBefore, ann.getBytes("/api/detections/" + bird + "/crop"));
        ann.post("/api/photos/known", Map.of("sha256", List.of(hash))).andExpect(jsonPath("$.items[0].linked").value(true));
        ann.get("/api/photos").andExpect(jsonPath("$.items[0].linked_sha256").value(hash));
        ann.upload("again.jpg", "image/jpeg", original).andExpect(status().isConflict());
        ann.post("/api/photos/" + id + "/link", Map.of("sha256", hash)).andExpect(status().isOk()); // nothing to do
    }

    @Test
    void theCopyStaysWhenTheFileIsAnotherOneOrTheModelStillNeedsIt() throws Exception {
        TestClient ann = signedInClient("ann");
        long id = upload(ann);
        ann.post("/api/photos/" + id + "/link", Map.of("sha256", "0".repeat(64))).andExpect(status().isConflict());
        ann.post("/api/photos/" + id + "/link", Map.of()).andExpect(status().isBadRequest());
        TestClient bob = signedInClient("bob");
        bob.post("/api/photos/" + id + "/link", Map.of("sha256", hash)).andExpect(status().isNotFound());
        bob.post("/api/photos/known", Map.of("sha256", List.of(hash))).andExpect(jsonPath("$.items", hasSize(0)));
        assertTrue(storage.exists(photo(id).getFilePath()));

        model.failFromNowOn();
        long failed = upload(bob);
        bob.post("/api/photos/" + failed + "/link", Map.of("sha256", hash)).andExpect(status().isConflict());
        assertTrue(storage.exists(photo(failed).getFilePath()));
    }

    @Test
    void aNewPlaceDoesNotShowThePreviewToTheModelButTheOriginal() throws Exception {
        TestClient ann = signedInClient("ann");
        long id = upload(ann);
        ann.post("/api/photos/" + id + "/link", Map.of("sha256", hash)).andExpect(status().isOk());
        String preview = photo(id).getFilePath();

        ann.patch("/api/photos/" + id, Map.of("place", "Seattle, Washington, USA")).andExpect(status().isOk());
        assertNull(model.lastPlace());

        ann.uploadTo("/api/photos/" + id + "/original", "x.jpg", TestImages.jpeg(30, 20)).andExpect(status().isConflict());
        ann.uploadTo("/api/photos/" + id + "/original", "bird.jpg", original).andExpect(status().isOk())
                .andExpect(jsonPath("$.linked_sha256").value(nullValue()));
        assertFalse(storage.exists(preview));
        assertArrayEquals(original, ann.getBytes("/api/photos/" + id + "/file"));
        ann.patch("/api/photos/" + id, Map.of("place", "Seattle, Washington, USA")).andExpect(status().isOk());
        assertEquals("Seattle, Washington, USA", model.lastPlace().name());
    }

    @Test
    void deletingALinkedPhotoLeavesNoFiles() throws Exception {
        TestClient ann = signedInClient("ann");
        long id = upload(ann);
        ann.post("/api/photos/" + id + "/link", Map.of("sha256", hash)).andExpect(status().isOk());
        Photo linked = photo(id);
        String crop = detections.findByPhotoIdInOrderByIdAsc(List.of(id)).get(0).getCropPath();
        assertTrue(storage.exists(crop));
        ann.delete("/api/photos/" + id).andExpect(status().isNoContent());
        for (String path : new String[] {linked.getFilePath(), linked.getThumbPath(), crop}) assertFalse(storage.exists(path));
    }
}
