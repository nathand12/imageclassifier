package com.example.imageclassifier;

import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.nullValue;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.example.imageclassifier.support.ApiTestBase;
import com.example.imageclassifier.support.TestClient;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

class SpeciesAndSightingApiTest extends ApiTestBase {

    @Test
    void importerLoadedEverySpeciesFromTheFile() throws Exception {
        JsonNode file = json.readTree(Files.readAllBytes(Path.of("../species-data/output/species_info.json")));
        assertEquals(854, jdbc.queryForObject("select count(*) from species", Integer.class));
        assertEquals(file.get("species_count").asInt(), jdbc.queryForObject("select count(*) from species", Integer.class));
        assertEquals(1, jdbc.queryForObject("select count(*) from species_import", Integer.class));
    }

    @Test
    void birdRecordIsReturnedWithAllItsParts() throws Exception {
        TestClient client = signedInClient("ann");
        client.get("/api/birds/turdus_migratorius")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value("turdus_migratorius"))
                .andExpect(jsonPath("$.label").value("Turdus_migratorius"))
                .andExpect(jsonPath("$.common_name").value("American Robin"))
                .andExpect(jsonPath("$.taxonomy.family_common").isNotEmpty())
                .andExpect(jsonPath("$.appearance.colors.primary").isArray())
                .andExpect(jsonPath("$.media").exists());
        // The id is the lower-case label, so a differently written id finds the same bird.
        client.get("/api/birds/Turdus_Migratorius").andExpect(status().isOk());
    }

    @Test
    void birdListCarriesTheFirstPhotoOfEachBird() throws Exception {
        TestClient client = signedInClient("ann");
        // Every summary has a "photo" key: an object with a url, or null for birds without a photo.
        client.get("/api/birds?q=American Robin&limit=5")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[0].photo").exists())
                .andExpect(jsonPath("$.items[0].photo.url").isNotEmpty())
                .andExpect(jsonPath("$.items[0].photo.license").isNotEmpty());
        // The bird record keeps its media block, with the photos when the data has them.
        client.get("/api/birds/turdus_migratorius")
                .andExpect(jsonPath("$.media.image_url").exists());
    }

    @Test
    void unknownBirdIs404() throws Exception {
        signedInClient("ann").get("/api/birds/no_such_bird")
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.detail").value("We couldn't find that bird."));
    }

    @Test
    void birdsNeedASession() throws Exception {
        newClient().get("/api/birds").andExpect(status().isUnauthorized());
    }

    @Test
    void birdSearchByNameIgnoresCaseAndMatchesAnywhere() throws Exception {
        TestClient client = signedInClient("ann");
        client.get("/api/birds?q=ROBIN&limit=100")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[*].id").value(hasItem("turdus_migratorius")))
                .andExpect(jsonPath("$.items[0].scientific_name").isNotEmpty())
                .andExpect(jsonPath("$.items[0].colors.accent").isArray());
        // scientific name
        client.get("/api/birds?q=migratorius")
                .andExpect(jsonPath("$.items[*].id").value(hasItem("turdus_migratorius")));
        client.get("/api/birds?q=zzzzqqq").andExpect(jsonPath("$.total").value(0)).andExpect(jsonPath("$.items", hasSize(0)));
        // characters with a meaning in LIKE are plain text here
        client.get("/api/birds?q=%25").andExpect(jsonPath("$.total").value(0));
    }

    @Test
    void birdsFilterByHabitatAndAreSortedByCommonName() throws Exception {
        TestClient client = signedInClient("ann");
        String forest = client.get("/api/birds?habitat=forest&limit=100").andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        JsonNode items = json.readTree(forest).get("items");
        assertEquals(true, items.size() > 0);
        String previous = "";
        for (JsonNode item : items) {
            assertEquals("Forest", item.get("habitat_primary").asString());
            String name = item.get("common_name").asString();
            assertEquals(true, previous.compareTo(name) <= 0, previous + " before " + name);
            previous = name;
        }
    }

    @Test
    void birdsPageWithCursor() throws Exception {
        TestClient client = signedInClient("ann");
        client.get("/api/birds?limit=5")
                .andExpect(jsonPath("$.items", hasSize(5)))
                .andExpect(jsonPath("$.total").value(854))
                .andExpect(jsonPath("$.next_cursor").value("5"));
        client.get("/api/birds?limit=100&cursor=800")
                .andExpect(jsonPath("$.items", hasSize(54)))
                .andExpect(jsonPath("$.next_cursor").value(nullValue()));
        client.get("/api/birds").andExpect(jsonPath("$.items", hasSize(24)));
        client.get("/api/birds?limit=201").andExpect(status().isBadRequest());
        client.get("/api/birds?cursor=x").andExpect(status().isBadRequest());
    }

    @Test
    void birdsPageWithANumber() throws Exception {
        TestClient client = signedInClient("ann");
        String second = client.get("/api/birds?limit=5&cursor=5").andReturn().getResponse().getContentAsString();
        client.get("/api/birds?limit=5&page=2").andExpect(status().isOk())
                .andExpect(jsonPath("$.items[0].id").value(json.readTree(second).get("items").get(0).get("id").asString()));
        client.get("/api/birds?page=0").andExpect(status().isBadRequest());
    }

    @Test
    void birdsFilterByWhereTheyLive() throws Exception {
        TestClient client = signedInClient("ann");
        client.get("/api/birds?q=cardinal&states=OH").andExpect(jsonPath("$.items[*].id").value(hasItem("cardinalis_cardinalis")));
        client.get("/api/birds?q=cardinal&states=AK").andExpect(jsonPath("$.items[*].id").value(not(hasItem("cardinalis_cardinalis"))));
        // any of the states is enough
        client.get("/api/birds?q=cardinal&states=AK,OH").andExpect(jsonPath("$.items[*].id").value(hasItem("cardinalis_cardinalis")));
        client.get("/api/birds?states=ZZ").andExpect(jsonPath("$.total").value(0));
    }

    @Test
    void aBirdIsAlsoFoundByItsSecondHabitat() throws Exception {
        TestClient client = signedInClient("ann");
        client.get("/api/birds?habitat=Desert&limit=100")
                .andExpect(jsonPath("$.items[*].id").value(hasItem("geococcyx_californianus")));
    }

    @Test
    void birdsFilterByFamilyColourSizeAndSeen() throws Exception {
        TestClient client = signedInClient("ann");
        client.get("/api/birds/families").andExpect(jsonPath("$").value(hasItem("Hummingbirds")));
        client.get("/api/birds?family=Hummingbirds&limit=1").andExpect(jsonPath("$.items[0].family_common").value("Hummingbirds"));
        client.get("/api/birds?q=northern cardinal&color=red&size=small").andExpect(jsonPath("$.total").value(1));
        client.get("/api/birds?q=northern cardinal&color=blue").andExpect(jsonPath("$.total").value(0));

        client.post("/api/sightings", Map.of("species_id", "turdus_migratorius"));
        client.get("/api/birds?seen=true").andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.items[0].id").value("turdus_migratorius"));
        client.get("/api/birds?seen=false").andExpect(jsonPath("$.total").value(853));
        signedInClient("bob").get("/api/birds?seen=true").andExpect(jsonPath("$.total").value(0));
    }

    @Test
    void birdsCanBeSorted() throws Exception {
        TestClient client = signedInClient("ann");
        client.get("/api/birds?family=Hummingbirds&sort=largest&limit=1").andExpect(status().isOk());
        client.get("/api/birds?q=swan&sort=largest&limit=1").andExpect(jsonPath("$.items[0].id").value("cygnus_buccinator"));
        // Common in Ohio is not common in Hawaii.
        client.get("/api/birds?states=OH&sort=common&limit=30").andExpect(jsonPath("$.items[*].id").value(hasItem("cardinalis_cardinalis")));
        client.get("/api/birds?states=OH&sort=rare&limit=30").andExpect(jsonPath("$.items[*].id").value(not(hasItem("cardinalis_cardinalis"))));
        for (String sort : new String[] {"name", "name_desc", "family", "smallest"}) {
            client.get("/api/birds?limit=1&sort=" + sort).andExpect(status().isOk());
        }
        client.get("/api/birds?sort=sideways").andExpect(status().isBadRequest());
    }

    @Test
    void theBirdOfTheDayStaysTheSameAllDay() throws Exception {
        TestClient client = signedInClient("ann");
        String first = client.get("/api/birds/daily?date=2026-12-26").andExpect(status().isOk())
                .andExpect(jsonPath("$.photo.url").isNotEmpty()).andReturn().getResponse().getContentAsString();
        assertEquals(first, client.get("/api/birds/daily?date=2026-12-26").andReturn().getResponse().getContentAsString());
        client.get("/api/birds/daily?date=2026-12-26&states=HI").andExpect(status().isOk());
        client.get("/api/birds/daily?date=today").andExpect(status().isBadRequest());
    }

    // ---- sightings -------------------------------------------------------------------------------

    @Test
    void manualSightingAddAndRemove() throws Exception {
        TestClient client = signedInClient("ann");
        client.get("/api/sightings").andExpect(jsonPath("$.items", hasSize(0)));

        client.post("/api/sightings", Map.of("species_id", "turdus_migratorius"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.items", hasSize(1)))
                .andExpect(jsonPath("$.items[0].count").value(1))
                .andExpect(jsonPath("$.items[0].manual_count").value(1));
        client.post("/api/sightings", Map.of("species_id", "turdus_migratorius"))
                .andExpect(jsonPath("$.items[0].count").value(2))
                .andExpect(jsonPath("$.items[0].manual_count").value(2))
                .andExpect(jsonPath("$.items[0].first_seen").isNotEmpty())
                .andExpect(jsonPath("$.items[0].colors.primary").isArray())
                .andExpect(jsonPath("$.items[0].photo.url").isNotEmpty());

        client.delete("/api/sightings/latest?species_id=turdus_migratorius")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[0].count").value(1))
                .andExpect(jsonPath("$.items[0].manual_count").value(1));
        client.delete("/api/sightings/latest?species_id=turdus_migratorius")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items", hasSize(0)));
    }

    @Test
    void removingWhenThereIsNoManualSightingIs409() throws Exception {
        TestClient client = signedInClient("ann");
        client.delete("/api/sightings/latest?species_id=turdus_migratorius")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.detail").value("There is no sighting to remove."));
    }

    @Test
    void minusNeverRemovesASightingThatCameFromAPhoto() throws Exception {
        TestClient client = signedInClient("ann");
        long photoId = json.readTree(client.upload("a.jpg", "image/jpeg",
                com.example.imageclassifier.support.TestImages.jpeg(100, 100)).andReturn().getResponse().getContentAsString())
                .get("id").asLong();
        long detectionId = json.readTree(client.get("/api/photos/" + photoId).andReturn().getResponse().getContentAsString())
                .get("detections").get(0).get("id").asLong();
        client.patch("/api/detections/" + detectionId, Map.of("action", "confirm"));

        client.delete("/api/sightings/latest?species_id=turdus_migratorius").andExpect(status().isConflict());

        client.post("/api/sightings", Map.of("species_id", "turdus_migratorius"))
                .andExpect(jsonPath("$.items[0].count").value(2))
                .andExpect(jsonPath("$.items[0].manual_count").value(1));
        client.delete("/api/sightings/latest?species_id=turdus_migratorius")
                .andExpect(jsonPath("$.items[0].count").value(1))
                .andExpect(jsonPath("$.items[0].manual_count").value(0));
    }

    @Test
    void manualSightingOfAnUnknownSpeciesIs400() throws Exception {
        TestClient client = signedInClient("ann");
        client.post("/api/sightings", Map.of("species_id", "no_such_bird")).andExpect(status().isBadRequest());
        client.post("/api/sightings", Map.of("other", "x")).andExpect(status().isBadRequest());
    }

    @Test
    void sightingsAreListedNewestFirstAndAreNotSharedBetweenUsers() throws Exception {
        TestClient ann = signedInClient("ann");
        TestClient bob = signedInClient("bob");
        ann.post("/api/sightings", Map.of("species_id", "turdus_migratorius"));
        ann.post("/api/sightings", Map.of("species_id", "cyanocitta_cristata"));

        ann.get("/api/sightings")
                .andExpect(jsonPath("$.items", hasSize(2)))
                .andExpect(jsonPath("$.items[0].species_id").value("cyanocitta_cristata"));
        bob.get("/api/sightings").andExpect(jsonPath("$.items", hasSize(0)));
        bob.delete("/api/sightings/latest?species_id=turdus_migratorius").andExpect(status().isConflict());
        ann.get("/api/sightings").andExpect(jsonPath("$.items[*].species_id", not(hasItem("nothing"))));
    }
}
