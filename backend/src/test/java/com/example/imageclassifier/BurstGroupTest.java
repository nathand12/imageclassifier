package com.example.imageclassifier;

import static com.example.imageclassifier.support.StubModelClient.look;
import static com.example.imageclassifier.support.StubModelClient.one;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.example.imageclassifier.dto.BoxDto;
import com.example.imageclassifier.dto.ClassifyResponse;
import com.example.imageclassifier.service.BurstGroups;
import com.example.imageclassifier.service.FingerprintBackfill;
import com.example.imageclassifier.service.UploadService;
import com.example.imageclassifier.support.ApiTestBase;
import com.example.imageclassifier.support.TestClient;
import com.example.imageclassifier.support.TestImages;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockMultipartFile;
import tools.jackson.databind.JsonNode;

/** Bursts are grouped by the app; names are shared by how much the birds look alike. */
class BurstGroupTest extends ApiTestBase {

    private static final String ROBIN = "Turdus_migratorius";
    private static final String JAY = "Cyanocitta_cristata";
    private static final String CARDINAL = "Cardinalis_cardinalis";

    @Autowired UploadService uploads;
    @Autowired FingerprintBackfill backfill;
    @Autowired BurstGroups bursts;

    private TestClient ann;
    private int size = 100; // every photo is a different file

    @BeforeEach
    void signIn() throws Exception {
        ann = signedInClient("ann");
    }

    private long photo(TestClient client, String time, String camera, ClassifyResponse answer) throws Exception {
        model.answerWith(answer);
        byte[] jpeg = TestImages.jpegWithExif(size++, 80, 1, "FUJIFILM", camera, "2026:12:03 " + time);
        String body = client.upload("p" + size + ".jpg", "image/jpeg", jpeg).andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return json.readTree(body).get("id").asLong();
    }

    private long photo(String time, ClassifyResponse answer) throws Exception {
        return photo(ann, time, "X-S20", answer);
    }

    private long sure(String time, String label, double degrees) throws Exception {
        return photo(time, one(label, 0.98, false, degrees));
    }

    private long unsure(String time, String label, double degrees) throws Exception {
        return photo(time, one(label, 0.6, true, degrees));
    }

    private JsonNode get(String url) throws Exception {
        return json.readTree(ann.get(url).andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
    }

    private JsonNode post(String url, Object body) throws Exception {
        return json.readTree(ann.post(url, body).andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
    }

    private static Map<String, Object> ids(Long... ids) {
        return Map.of("photo_ids", List.of(ids));
    }

    private static Map<String, Object> exactly(Long... ids) {
        return Map.of("photo_ids", List.of(ids), "exact", true);
    }

    private Long group(long photo) {
        return jdbc.queryForObject("select group_id from photo where id = ?", Long.class, photo);
    }

    private Long suggestion(long photo) {
        return jdbc.queryForObject("select suggestion_id from photo where id = ?", Long.class, photo);
    }

    private String borrowed(long photo) {
        return jdbc.queryForObject("select group_species from detection where photo_id = ?", String.class, photo);
    }

    private String named(long photo) {
        return jdbc.queryForObject("select confirmed_species from detection where photo_id = ?", String.class, photo);
    }

    private long bird(long photo) {
        return jdbc.queryForObject("select id from detection where photo_id = ?", Long.class, photo);
    }

    private void answer(long photo, String action) throws Exception {
        ann.patch("/api/detections/" + bird(photo), Map.of("action", action)).andExpect(status().isOk());
    }

    private long waiting() throws Exception {
        long queue = get("/api/detections/waiting").get("total").asLong();
        assertEquals(queue, get("/api/detections/counts").get("to_review").asLong(), "the tab and the queue agree");
        return queue;
    }

    private int seen(String label) throws Exception {
        for (JsonNode row : get("/api/sightings").get("items")) {
            if (row.get("species_id").asString().equals(label.toLowerCase())) {
                return row.get("count").asInt();
            }
        }
        return 0;
    }

    @Test
    void theModelHearsWhenAndWithWhichCameraAPhotoWasTaken() throws Exception {
        sure("10:00:00", ROBIN, 0);
        assertEquals("2026-12-03T10:00", model.lastShot().takenAt().toString());
        assertTrue(model.lastShot().series().matches("\\d+/.*X-S20"), model.lastShot().series());
        ann.upload("no-date.jpg", "image/jpeg", TestImages.jpeg(60, 40)).andExpect(status().isCreated());
        assertNull(model.lastShot());
    }

    @Test
    void theListOfPhotosCanShowAGroupAsOne() throws Exception {
        long a = unsure("10:00:00", ROBIN, 0);
        long b = sure("10:00:02", ROBIN, 10);
        long alone = sure("11:00:00", JAY, 90);
        assertEquals(group(a), group(b));
        assertEquals(3, get("/api/photos").get("total").asLong());

        JsonNode page = get("/api/photos?grouped=true&sort=newest");
        assertEquals(2, page.get("total").asLong());
        assertEquals(alone, page.get("items").get(0).get("id").asLong());
        assertEquals(b, page.get("items").get(1).get("id").asLong(), "the one the model saw best");
        assertEquals(2, page.get("items").get(1).get("group_size").asLong());
        assertEquals(b, get("/api/photos?grouped=true&sort=newest&limit=1&page=2").get("items").get(0).get("id").asLong());
        ann.get("/api/photos/counts").andExpect(jsonPath("$.all").value(2)).andExpect(jsonPath("$.spotted").value(2));
        ann.get("/api/photos/species").andExpect(jsonPath("$.items[0].photo_count").value(1));

        answer(b, "reject"); // now the other one waits for the user
        JsonNode review = get("/api/photos?grouped=true&show=review");
        assertEquals(1, review.get("total").asLong());
        assertEquals(a, review.get("items").get(0).get("id").asLong());
    }

    @Test
    void photosCanBeFoundByTheTimeTheyWereUploaded() throws Exception {
        long old = sure("10:00:00", ROBIN, 0);
        long early = sure("10:00:02", ROBIN, 5);
        long late = sure("11:00:00", JAY, 90);
        Map.of(old, "2026-12-01T23:50:00Z", early, "2026-12-02T00:05:00Z", late, "2026-12-02T09:00:00.5Z").forEach((id, at) ->
                jdbc.update("update photo set uploaded_at = cast(? as timestamptz) where id = ?", at, id));

        JsonNode uploads = get("/api/photos/uploads").get("items");
        assertEquals(3, uploads.size(), "a pause of nine hours, and midnight");
        assertEquals("2026-12-02T09:00:00Z", uploads.get(0).get("from").asString());
        assertEquals("2026-12-02T09:00:01Z", uploads.get(0).get("to").asString());
        assertEquals(2, get("/api/photos/uploads?zone=America/New_York").get("items").size(), "the same evening there");

        String day = "/api/photos?uploaded_from=2026-12-02T00:00:00Z&uploaded_to=2026-12-03T00:00:00Z";
        assertEquals(2, get(day).get("total").asLong());
        JsonNode cards = get(day + "&grouped=true&sort=newest").get("items");
        assertEquals(late, cards.get(0).get("id").asLong());
        assertEquals(early, cards.get(1).get("id").asLong(), "the photo of the group that was uploaded then");
        assertEquals(1, get("/api/photos?uploaded_from=2026-12-02T09:00:00Z&uploaded_to=2026-12-02T09:00:01Z").get("total").asLong());
        ann.get("/api/photos?uploaded_from=yesterday").andExpect(status().isBadRequest());
    }

    // ---- what the app does by itself -------------------------------------------------------------

    @Test
    void aSurePhotoNamesTheUnsureOneInEitherOrder() throws Exception {
        long a = sure("10:00:00", ROBIN, 0);
        long b = unsure("10:00:04", JAY, 30); // another first guess, but it looks the same
        long c = unsure("11:00:00", CARDINAL, 0);
        assertEquals(1, waiting());
        long d = sure("11:00:02", CARDINAL, 20);

        assertEquals(group(a), group(b));
        assertEquals(group(c), group(d));
        assertNotEquals(group(a), group(c));
        assertEquals("turdus_migratorius", borrowed(b));
        assertEquals("cardinalis_cardinalis", borrowed(c));
        assertEquals(0, waiting());
        assertEquals(1, seen(ROBIN));
        assertEquals(1, seen(CARDINAL));
        assertEquals(0, seen(JAY));
        ann.get("/api/photos/" + b).andExpect(jsonPath("$.detections[0].from_group.common_name").value("American Robin"))
                .andExpect(jsonPath("$.detections[0].review_status").value("UNREVIEWED"))
                .andExpect(jsonPath("$.group_size").value(2));
        ann.get("/api/photos?species=turdus_migratorius").andExpect(jsonPath("$.total").value(2));
        ann.get("/api/photos?show=review").andExpect(jsonPath("$.total").value(0));
        ann.get("/api/photos?show=spotted").andExpect(jsonPath("$.total").value(4));
    }

    @Test
    void onlyTimeAndCameraKeepPhotosApart() throws Exception {
        long a = sure("10:00:00", ROBIN, 0);
        long other = photo(ann, "10:00:01", "X-T5", one(ROBIN, 0.98, false, 0));
        long late = sure("10:00:11", ROBIN, 0);
        for (long id : List.of(a, other, late)) {
            assertNull(group(id));
        }
    }

    @Test
    void aBurstIsOneGroupThatNamesEveryBirdOnIt() throws Exception {
        ClassifyResponse.Bird robin = one(ROBIN, 0.98, false, 0).birds().get(0);
        ClassifyResponse.Bird second = new ClassifyResponse.Bird(new BoxDto(210, 20, 390, 180), 0.9, false, robin.top(), look(10));
        long two = photo("10:00:00", com.example.imageclassifier.support.StubModelClient.response(robin, second));
        long jay = sure("10:00:01", JAY, 90);
        long jayToo = sure("10:00:02", JAY, 90);
        long open = unsure("10:00:03", CARDINAL, 180); // looks like none of them
        long none = photo("10:00:04", com.example.imageclassifier.support.StubModelClient.response());
        for (long id : List.of(jay, jayToo, open, none)) {
            assertEquals(group(two), group(id));
        }
        assertNull(borrowed(open), "being in the group is no reason for a name");
        assertEquals(1, waiting());
        assertEquals(2, seen(ROBIN));
        assertEquals(1, seen(JAY));

        JsonNode page = get("/api/photos?grouped=true");
        assertEquals(1, page.get("total").asLong());
        JsonNode birds = page.get("items").get(0).get("group_birds");
        assertEquals(3, birds.size());
        assertEquals("Cyanocitta cristata", birds.get(0).get("name").asString(), "on most photos");
        assertEquals("Turdus migratorius", birds.get(1).get("name").asString());
        assertEquals(2, birds.get(1).get("count").asInt());
        assertTrue(birds.get(2).get("unsure").asBoolean());
    }

    @Test
    void aPhotoWithoutAnAnswerStaysOnItsOwn() throws Exception {
        long a = sure("10:00:00", ROBIN, 0);
        model.failFromNowOn();
        byte[] jpeg = TestImages.jpegWithExif(size++, 80, 1, "FUJIFILM", "X-S20", "2026:12:03 10:00:01");
        ann.upload("failed.jpg", "image/jpeg", jpeg).andExpect(status().isCreated());
        assertNull(group(a));
    }

    @Test
    void aLongBurstIsOneGroupAndAPhotoWithoutADateIsNone() throws Exception {
        long a = sure("10:00:00", ROBIN, 0), b = sure("10:00:09", ROBIN, 0), c = sure("10:00:18", ROBIN, 0);
        assertEquals(group(a), group(c));
        assertEquals(group(a), group(b));
        model.answerWith(one(ROBIN, 0.98, false, 0));
        ann.upload("x.jpg", "image/jpeg", TestImages.jpeg(300, 200)).andExpect(status().isCreated());
        ann.upload("y.jpg", "image/jpeg", TestImages.jpeg(301, 200)).andExpect(status().isCreated());
        ann.get("/api/photos").andExpect(jsonPath("$.items[0].group_size").value(1)).andExpect(jsonPath("$.items[0].group_id").isEmpty());
        assertEquals(3, seen(ROBIN));
    }

    @Test
    void twoSureNamesThatBothFitGiveNoName() throws Exception {
        sure("10:00:00", ROBIN, 0);
        sure("10:00:01", JAY, 60);
        long between = unsure("10:00:02", CARDINAL, 30);
        assertNull(borrowed(between));
        assertEquals(1, waiting());
    }

    @Test
    void aBirdThatIsTooBlurryNeitherGivesNorTakesAName() throws Exception {
        long good = sure("10:00:00", ROBIN, 0);
        long named = unsure("10:00:01", JAY, 10);
        assertEquals("turdus_migratorius", borrowed(named));
        answer(named, "blurry");
        assertNull(borrowed(named));
        assertEquals(1, seen(ROBIN));
        assertEquals(group(good), group(named), "the photo stays in its group");
        JsonNode birds = get("/api/photos?grouped=true").get("items").get(0).get("group_birds");
        assertEquals(1, birds.size());

        answer(good, "blurry");
        answer(named, "undo");
        assertNull(borrowed(named), "no name from a blurry one");
        assertEquals(1, waiting());
        assertEquals(0, seen(ROBIN));
        answer(good, "undo");
        assertEquals("turdus_migratorius", borrowed(named));
        assertEquals(0, waiting());
    }

    @Test
    void tooBlurryIsOnlyAboutTheBirdTheUserMarked() throws Exception {
        long a = unsure("10:00:00", ROBIN, 0), b = unsure("10:00:01", ROBIN, 0);
        assertEquals(1, waiting(), "one bird on two photos");
        answer(a, "blurry");
        ann.get("/api/photos/" + a).andExpect(jsonPath("$.detections[0].review_status").value("TOO_BLURRY"));
        ann.get("/api/photos/" + b).andExpect(jsonPath("$.detections[0].review_status").value("UNREVIEWED"));
        assertEquals(1, waiting());
        answer(b, "confirm");
        assertEquals(0, waiting());
        assertNull(borrowed(a));
        ann.get("/api/photos/" + a).andExpect(jsonPath("$.detections[0].review_status").value("TOO_BLURRY"));
    }

    @Test
    void aLabelInTheReviewIsForThatBirdOnAllItsPhotosAndForNoOtherBird() throws Exception {
        long a = unsure("10:00:00", ROBIN, 0), b = unsure("10:00:01", ROBIN, 0);
        ClassifyResponse.Bird jay = one(JAY, 0.5, true, 40).birds().get(0);
        ClassifyResponse.Bird other = new ClassifyResponse.Bird(new BoxDto(210, 20, 390, 180), 0.9, true,
                one(ROBIN, 0.5, true, 0).birds().get(0).top(), look(80));
        long both = photo("11:00:00", com.example.imageclassifier.support.StubModelClient.response(jay, other));
        assertEquals(3, waiting());

        for (String[] each : new String[][] {{"not_sure", "not_sure"}, {"blurry", "too_blurry"}, {"reject", "not_a_bird"}, {"discard", "discarded"}, {"no", "wrong_guess"}}) {
            ann.patch("/api/detections/" + bird(a), Map.of("action", each[0], "also", List.of(bird(b)))).andExpect(status().isOk());
            assertEquals(2, waiting(), "done with this bird: " + each[0]);
            // Blurry birds are compared with no others, so each of their photos is listed.
            int listed = each[0].equals("not_sure") || each[0].equals("no") ? 1 : 2;
            JsonNode list = get("/api/detections/waiting?list=" + each[1]);
            assertEquals(listed, list.get("total").asInt());
            assertEquals(listed, get("/api/detections/counts").get(each[1]).asInt());
            assertEquals(listed == 1 ? 2 : 1, list.get("items").get(0).get("detection_ids").size());
        }
        ann.patch("/api/detections/" + bird(a), Map.of("action", "undo", "also", List.of(bird(b)))).andExpect(status().isOk());
        assertEquals(3, waiting());

        // One of two birds on a photo: the other one is still asked about.
        long first = get("/api/photos/" + both).get("detections").get(0).get("id").asLong();
        ann.patch("/api/detections/" + first, Map.of("action", "not_sure")).andExpect(status().isOk());
        assertEquals(2, waiting());
        ann.get("/api/photos/" + both).andExpect(jsonPath("$.detections[0].not_sure").value(true))
                .andExpect(jsonPath("$.detections[1].not_sure").value(false));
        assertEquals(1, get("/api/detections/counts").get("not_sure").asInt());
        ann.patch("/api/detections/" + first, Map.of("action", "confirm")).andExpect(status().isOk());
        assertEquals(0, get("/api/detections/counts").get("not_sure").asInt());
        assertEquals(2, waiting());
        ann.get("/api/detections/waiting?list=nonsense").andExpect(status().isBadRequest());
    }

    @Test
    void anotherPhotoOfABirdTheUserWasNotSureAboutIsNotAskedAbout() throws Exception {
        long a = unsure("10:00:00", ROBIN, 0);
        answer(a, "not_sure");
        unsure("10:00:01", ROBIN, 0);
        assertEquals(0, waiting());
        JsonNode list = get("/api/detections/waiting?list=not_sure");
        assertEquals(1, list.get("total").asInt());
        assertEquals(2, list.get("items").get(0).get("detection_ids").size());
        assertEquals(1, get("/api/detections/counts").get("not_sure").asInt());
        answer(a, "undo");
        assertEquals(1, waiting(), "undo brings the bird back, on both photos");
        assertEquals(0, get("/api/detections/counts").get("not_sure").asInt());
    }

    @Test
    void aNoWaitsForAnotherNameAndThatNameReachesAllPhotos() throws Exception {
        long a = unsure("10:00:00", ROBIN, 0), b = unsure("10:00:01", ROBIN, 0);
        String url = "/api/detections/" + bird(a);
        ann.patch(url, Map.of("action", "no", "also", List.of(bird(b)))).andExpect(status().isOk())
                .andExpect(jsonPath("$.wrong_species").value("turdus_migratorius"));
        assertEquals(0, waiting());
        long sure = photo("10:00:02", one(ROBIN, 0.99, false, 0));
        assertNull(borrowed(a), "not the name the user said no to");
        ann.delete("/api/photos/" + sure);

        ann.patch(url, Map.of("action", "correct", "species", "cyanocitta_cristata", "also", List.of(bird(b)))).andExpect(status().isOk());
        assertEquals("cyanocitta_cristata", named(b));
        ann.patch(url, Map.of("action", "no", "species", "turdus_migratorius", "also", List.of(bird(b)))).andExpect(status().isOk());
        assertNull(named(b));
        ann.patch(url, Map.of("action", "confirm", "also", List.of(bird(b)))).andExpect(status().isOk()); // a change of mind
        assertEquals("turdus_migratorius", named(b));
        assertEquals(0, waiting());
        assertEquals(1, get("/api/detections/counts").get("reviewed").asInt());
    }

    @Test
    void anAnswerIsKeptOnEveryPhotoItWasGivenFor() throws Exception {
        long a = unsure("10:00:00", ROBIN, 0), b = unsure("10:00:01", ROBIN, 10), c = unsure("10:00:02", JAY, 20);
        ann.patch("/api/detections/" + bird(a), Map.of("action", "confirm", "also", List.of(bird(b)))).andExpect(status().isOk());
        assertEquals(0, waiting());
        // A look-alike gets another name: that says nothing about the birds that were answered.
        ann.patch("/api/detections/" + bird(c), Map.of("action", "correct", "species", "cyanocitta_cristata")).andExpect(status().isOk());
        assertEquals(0, waiting());
        assertEquals("turdus_migratorius", named(b));

        JsonNode reviewed = get("/api/detections/waiting?list=reviewed");
        assertEquals(2, reviewed.get("total").asInt(), "one entry for each bird, not for each photo");
        assertEquals(3, reviewed.get("items").get(0).get("detection_ids").size() + reviewed.get("items").get(1).get("detection_ids").size());
        ann.patch("/api/detections/" + bird(a), Map.of("action", "undo", "also", List.of(bird(b), bird(c)))).andExpect(status().isOk());
        assertNull(named(b));
        assertEquals("cyanocitta_cristata", named(c), "another name stays");
    }

    @Test
    void anAnswerAboutOneBirdDoesNotBringBackOthers() throws Exception {
        long source = sure("10:00:00", ROBIN, 0);
        long b = unsure("10:00:01", ROBIN, 10), c = unsure("10:00:02", JAY, 20);
        assertEquals(0, waiting());
        ann.patch("/api/detections/" + bird(c), Map.of("action", "correct", "species", "cyanocitta_cristata")).andExpect(status().isOk());
        assertEquals("turdus_migratorius", borrowed(b));
        assertEquals(0, waiting());
        answer(source, "reject"); // the name came from there
        assertNotEquals("turdus_migratorius", borrowed(b));
    }

    @Test
    void aNoToASureBirdTakesItOffTheLifeListUntilUndo() throws Exception {
        long sure = photo("10:00:00", one(ROBIN, 0.99, false, 0));
        assertEquals(1, seen(ROBIN));
        for (String no : List.of("no", "not_sure")) {
            answer(sure, no);
            assertEquals(0, seen(ROBIN));
            assertEquals(0, waiting());
            answer(sure, "undo");
            assertEquals(1, seen(ROBIN));
            assertEquals(1, get("/api/detections/counts").get("automatic").asInt());
        }
    }

    @Test
    void twoBirdsOnOnePhotoAreNeverTheSameBird() throws Exception {
        ClassifyResponse.Bird first = one(ROBIN, 0.98, false, 0).birds().get(0);
        ClassifyResponse.Bird second = new ClassifyResponse.Bird(new BoxDto(210, 20, 390, 180), 0.9, true, first.top(), look(10));
        long both = photo("10:00:00", com.example.imageclassifier.support.StubModelClient.response(first, second));
        long single = sure("10:00:01", ROBIN, 0);
        assertEquals(group(both), group(single));
        assertEquals(1, waiting(), "the second bird is not the first one");
        assertEquals(1, seen(ROBIN));
    }

    @Test
    void fourUploadsAtOnceGiveOneGroup() throws Exception {
        long annId = users.findAll().get(0).getId();
        model.answerWith(name -> one(ROBIN, name.equals("p2.jpg") ? 0.6 : 0.98, name.equals("p2.jpg"), 5));
        for (int round = 0; round < 3; round++) {
            List<Callable<Long>> work = new ArrayList<>();
            for (int i = 0; i < 4; i++) {
                String name = "p" + i + ".jpg";
                byte[] jpeg = TestImages.jpegWithExif(size++, 80, 1, "FUJIFILM", "X-S20", "2026:12:03 1" + round + ":00:0" + i);
                work.add(() -> uploads.upload(annId, new MockMultipartFile("file", name, "image/jpeg", jpeg), null, false).getId());
            }
            try (var pool = Executors.newFixedThreadPool(4)) {
                List<Long> made = new ArrayList<>();
                for (var done : pool.invokeAll(work)) {
                    made.add(done.get());
                }
                assertEquals(1, made.stream().map(this::group).distinct().count());
                assertTrue(made.stream().allMatch(id -> group(id) != null));
            }
        }
        assertEquals(0, waiting());
        assertEquals(3, seen(ROBIN));
    }

    // ---- the review ------------------------------------------------------------------------------

    @Test
    void oneAnswerNamesTheBirdOnEveryPhotoAndUndoTakesItBack() throws Exception {
        long a = unsure("10:00:00", ROBIN, 0), b = unsure("10:00:01", ROBIN, 10);
        long best = photo("10:00:02", one(ROBIN, 0.8, true, 20));
        assertEquals(1, waiting());
        ann.get("/api/detections/waiting").andExpect(jsonPath("$.items[0].photo_ids.length()").value(3))
                .andExpect(jsonPath("$.items[0].photo_ids[0]").value(best));

        answer(best, "confirm");
        assertEquals(0, waiting());
        assertEquals("turdus_migratorius", borrowed(a));
        assertEquals(1, seen(ROBIN));
        answer(best, "undo");
        assertEquals(1, waiting());
        assertNull(borrowed(b));
        assertEquals(0, seen(ROBIN));

        answer(best, "reject"); // only that box was no bird
        assertEquals(1, waiting());
        ann.get("/api/detections/waiting").andExpect(jsonPath("$.items[0].photo_ids.length()").value(2));
    }

    @Test
    void theUsersAnswersAreNeverChanged() throws Exception {
        long mine = unsure("10:00:00", CARDINAL, 0);
        ann.patch("/api/detections/" + bird(mine), Map.of("action", "correct", "species", "cyanocitta_cristata")).andExpect(status().isOk());
        long robin = sure("10:00:01", ROBIN, 0);
        ann.get("/api/photos/" + mine).andExpect(jsonPath("$.detections[0].confirmed_species").value("cyanocitta_cristata"))
                .andExpect(jsonPath("$.detections[0].from_group").isEmpty());
        assertEquals(group(mine), group(robin), "one burst, two birds");
        assertEquals(1, seen(ROBIN));
        assertEquals(1, seen(JAY));
    }

    @Test
    void confirmingABorrowedNameKeepsThatName() throws Exception {
        sure("10:00:00", ROBIN, 0);
        long other = unsure("10:00:01", JAY, 10);
        answer(other, "confirm");
        ann.get("/api/photos/" + other).andExpect(jsonPath("$.detections[0].confirmed_species").value("turdus_migratorius"));
    }

    @Test
    void withoutTheSurePhotoTheOtherOneWaitsAgain() throws Exception {
        long good = sure("10:00:00", ROBIN, 0);
        long other = unsure("10:00:01", JAY, 10);
        assertEquals(0, waiting());
        ann.delete("/api/photos/" + good).andExpect(status().isNoContent());
        assertEquals(1, waiting());
        assertNull(group(other));
        assertEquals(0, seen(ROBIN));
    }

    // ---- suggestions -----------------------------------------------------------------------------

    @Test
    void theSameBirdALittleLaterIsOnlySuggested() throws Exception {
        long a = sure("10:00:00", ROBIN, 0);
        long other = unsure("10:01:00", JAY, 300); // 0.5, and less with the next one
        long later = sure("10:03:00", ROBIN, 20); // 0.94, but three minutes later
        long muchLater = sure("10:30:00", ROBIN, 0);
        assertNull(group(a));
        assertNull(suggestion(other));
        assertEquals(1, waiting());
        assertEquals(3, seen(ROBIN));
        assertNull(suggestion(muchLater));
        ann.get("/api/photos/counts").andExpect(jsonPath("$.suggestions").value(1)).andExpect(jsonPath("$.groups").value(0));
        JsonNode item = get("/api/photos/groups/suggested").get("items").get(0);
        assertEquals(2, item.get("photos").size());
        assertEquals(a, item.get("photos").get(0).get("id").asLong(), "in the order they were taken");

        post("/api/photos/group", exactly(a, later));
        assertEquals(group(a), group(later));
        ann.get("/api/photos/counts").andExpect(jsonPath("$.suggestions").value(0)).andExpect(jsonPath("$.groups").value(1));
        assertEquals(2, seen(ROBIN));
    }

    @Test
    void aSuggestionCanAddToAGroupAndARefusedOneStaysAway() throws Exception {
        long a = sure("10:00:00", ROBIN, 0), b = sure("10:00:01", ROBIN, 0);
        long later = sure("10:02:00", ROBIN, 0);
        assertEquals(suggestion(a), suggestion(later));
        assertEquals(suggestion(a), suggestion(b));

        JsonNode undo = post("/api/photos/groups/refuse", ids(a, b, later));
        assertNull(suggestion(later));
        assertEquals(group(a), group(b), "the group itself was not refused");
        long c = sure("10:00:03", ROBIN, 0);
        assertEquals(group(a), group(c));
        assertNull(group(later));

        ann.post("/api/photos/groups/restore", undo).andExpect(status().isNoContent());
        assertEquals(suggestion(a), suggestion(later));
    }

    // ---- changes by the user ---------------------------------------------------------------------

    @Test
    void aPhotoTakenOutStaysOut() throws Exception {
        long a = sure("10:00:00", ROBIN, 0), b = sure("10:00:01", ROBIN, 0), out = unsure("10:00:02", ROBIN, 0);
        Long number = group(a);
        JsonNode undo = post("/api/photos/ungroup", ids(out));
        assertNull(group(out));
        assertEquals(number, group(b));
        assertEquals(1, waiting(), "its name came from the group");
        long next = sure("10:00:03", ROBIN, 0); // the app works out the burst again
        assertNull(group(out));
        assertNull(suggestion(out));
        assertEquals(number, group(a));
        assertNotEquals(number, group(next));

        ann.post("/api/photos/groups/restore", undo).andExpect(status().isNoContent());
        assertEquals(group(a), group(out));
        assertEquals(0, waiting());
        ann.get("/api/photos/groups").andExpect(jsonPath("$.items[0].by_hand").value(false));
    }

    @Test
    void aGroupCanBeSplitAndGetMorePhotos() throws Exception {
        long a = sure("10:00:00", ROBIN, 0), b = sure("10:00:01", ROBIN, 0), c = sure("10:00:02", ROBIN, 0), d = sure("10:00:03", ROBIN, 0);
        long extra = sure("12:00:00", ROBIN, 0);
        Long number = group(a);
        post("/api/photos/group", exactly(c, d));
        assertEquals(number, group(b));
        assertEquals(group(c), group(d));
        assertNotEquals(number, group(c));
        assertEquals(3, seen(ROBIN));

        JsonNode around = get("/api/photos/groups/" + number + "/around").get("items");
        assertEquals(List.of(c, d, extra), List.of(around.get(0).get("id").asLong(), around.get(1).get("id").asLong(), around.get(2).get("id").asLong()));
        JsonNode undo = post("/api/photos/group", exactly(a, b, extra));
        assertEquals(group(a), group(extra));
        assertEquals(2, seen(ROBIN));
        ann.post("/api/photos/groups/restore", undo).andExpect(status().isNoContent());
        assertNull(group(extra));
        assertEquals(group(a), group(b));

        // A group with one photo left is no group.
        post("/api/photos/ungroup", ids(c));
        assertNull(group(d));
    }

    @Test
    void theBirdOfAGroupCanBeChangedAndPutBack() throws Exception {
        long a = sure("10:00:00", ROBIN, 0), b = unsure("10:00:01", ROBIN, 0);
        answer(b, "confirm");
        JsonNode undo = post("/api/photos/group", Map.of("photo_ids", List.of(a, b), "species", "cyanocitta_cristata", "exact", true));
        assertEquals(1, seen(JAY));
        assertEquals(0, seen(ROBIN));
        ann.post("/api/photos/groups/restore", undo).andExpect(status().isNoContent());
        assertEquals(0, seen(JAY));
        assertEquals(1, seen(ROBIN));
        ann.get("/api/photos/" + a).andExpect(jsonPath("$.detections[0].review_status").value("UNREVIEWED"));
        ann.get("/api/photos/" + b).andExpect(jsonPath("$.detections[0].review_status").value("CONFIRMED"));
    }

    @Test
    void aGroupMadeByHandNamesItsUnsurePhotos() throws Exception {
        long a = sure("10:00:00", ROBIN, 0), b = unsure("15:00:00", ROBIN, 60), other = unsure("16:00:00", JAY, -80);
        post("/api/photos/group", ids(a, b, other));
        assertEquals("turdus_migratorius", borrowed(b));
        assertNull(borrowed(other), "another guess and another look");
        assertEquals(1, waiting());
        ann.get("/api/photos/groups").andExpect(jsonPath("$.total").value(1)).andExpect(jsonPath("$.items[0].by_hand").value(true))
                .andExpect(jsonPath("$.items[0].photos.length()").value(3));
        ann.get("/api/photos/groups?group=" + group(a)).andExpect(jsonPath("$.total").value(1));
        ann.get("/api/photos/groups?group=999999").andExpect(jsonPath("$.total").value(0));
    }

    @Test
    void anotherUsersPhotosAreOutOfReach() throws Exception {
        long a = sure("10:00:00", ROBIN, 0), b = sure("10:00:01", ROBIN, 0);
        TestClient bob = signedInClient("bob");
        long bobs = photo(bob, "10:00:02", "X-S20", one(ROBIN, 0.98, false, 0));
        assertNull(group(bobs));
        bob.get("/api/photos/groups?group=" + group(a)).andExpect(jsonPath("$.total").value(0));
        bob.get("/api/photos/groups/" + group(a) + "/around").andExpect(jsonPath("$.items.length()").value(0));
        bob.post("/api/photos/groups/refuse", ids(a, bobs)).andExpect(status().isNotFound());
        bob.post("/api/photos/current", ids(a, bobs)).andExpect(jsonPath("$.items.length()").value(1));
        bob.post("/api/photos/groups/restore", Map.of("photos", List.of(Map.of("id", a, "by_hand", false)), "birds", List.of(), "refused", List.of()))
                .andExpect(status().isNotFound());
        // A group number from outside does not let a photo into that group.
        bob.post("/api/photos/groups/restore", Map.of("photos", List.of(Map.of("id", bobs, "group_id", group(a), "by_hand", true)),
                "birds", List.of(), "refused", List.of())).andExpect(status().isNoContent());
        assertNotEquals(group(a), group(bobs));
        bob.post("/api/photos/groups/restore", Map.of("photos", List.of(), "birds", List.of(Map.of("id", bird(a))), "refused", List.of(bobs)))
                .andExpect(status().isNotFound());
        assertEquals(group(a), group(b));
    }

    // ---- photos from before ----------------------------------------------------------------------

    @Test
    void olderPhotosAreComparedAfterTheStart() throws Exception {
        model.leaveOutFingerprints();
        long a = sure("10:00:00", ROBIN, 0), b = unsure("10:00:01", JAY, 0);
        assertEquals(group(a), group(b), "taken together is enough");
        assertNull(borrowed(b), "nothing to compare yet");
        model.failFromNowOn();
        assertFalse(backfill.fillAll());
        model.reset();
        assertTrue(backfill.fillAll());
        assertEquals(group(a), group(b));
        assertEquals("turdus_migratorius", borrowed(b));
        Long number = group(a);
        assertTrue(backfill.fillAll());
        bursts.updateAll();
        assertEquals(number, group(a), "a second time changes nothing");
    }

    @Test
    void photosFromAnOlderVersionAreGroupedAgainAtTheStart() throws Exception {
        long a = sure("10:00:00", ROBIN, 0), b = sure("10:00:01", JAY, 90);
        long c = sure("11:00:00", ROBIN, 0), d = sure("11:00:01", JAY, 90);
        post("/api/photos/ungroup", Map.of("photo_ids", List.of(c, d)));
        // The older version kept different birds apart.
        jdbc.update("update photo set group_id = null where id in (?, ?)", a, b);
        bursts.updateAll();
        assertNotNull(group(a));
        assertEquals(group(a), group(b));
        assertNull(group(c), "the user took these apart");
    }
}
