package com.example.imageclassifier.service;

import com.example.imageclassifier.config.AppProperties;
import com.example.imageclassifier.repository.SpeciesRepository;
import com.example.imageclassifier.repository.SpeciesRepository.SpeciesRow;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Copies species_info.json into the species table when the app starts.
 *
 * It is safe to run on every start: the table remembers the SHA-256 hash of the file it
 * last imported. If the hash (and the row count) still match, nothing is read or written,
 * which keeps later starts fast. If the file changed, every record is upserted.
 * (Species removed from the file stay in the table, because sightings may point to them.)
 */
@Component
public class SpeciesImporter implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(SpeciesImporter.class);
    private static final int BATCH_SIZE = 200;

    private final AppProperties properties;
    private final SpeciesRepository species;
    private final TransactionTemplate transaction;
    private final JsonMapper json;

    public SpeciesImporter(AppProperties properties, SpeciesRepository species,
                           TransactionTemplate transaction, JsonMapper json) {
        this.properties = properties;
        this.species = species;
        this.transaction = transaction;
        this.json = json;
    }

    @Override
    public void run(ApplicationArguments args) throws Exception {
        Path file = Path.of(properties.speciesFile());
        if (!Files.isRegularFile(file)) {
            log.error("Species file not found: {}. The species table stays as it is.", file.toAbsolutePath());
            return;
        }
        byte[] bytes = Files.readAllBytes(file);
        String hash = sha256(bytes);

        boolean sameFile = species.importedFileHash().filter(hash::equals).isPresent();
        if (sameFile && species.count() == species.importedCount()) {
            log.info("Species table is up to date ({} species).", species.count());
            return;
        }

        JsonNode records = json.readTree(bytes).get("species");
        List<SpeciesRow> rows = new ArrayList<>();
        for (JsonNode record : records) {
            rows.add(toRow(record));
        }
        transaction.executeWithoutResult(status -> {
            for (int from = 0; from < rows.size(); from += BATCH_SIZE) {
                species.upsertAll(rows.subList(from, Math.min(from + BATCH_SIZE, rows.size())));
            }
            species.saveImportMarker(hash, rows.size());
        });
        log.info("Imported {} species.", rows.size());
    }

    private SpeciesRow toRow(JsonNode record) {
        JsonNode colors = record.path("appearance").path("colors");
        String colorsJson = json.writeValueAsString(java.util.Map.of(
                "primary", colors.path("primary").isArray() ? colors.get("primary") : json.createArrayNode(),
                "accent", colors.path("accent").isArray() ? colors.get("accent") : json.createArrayNode()));
        return new SpeciesRow(
                record.get("id").asString(),
                record.get("label").asString(),
                record.get("common_name").asString(),
                record.get("scientific_name").asString(),
                text(record.path("taxonomy").path("family_common")),
                text(record.path("habitat").path("primary")),
                colorsJson,
                record.toString());
    }

    private static String text(JsonNode node) {
        return node.isString() ? node.asString() : null;
    }

    private static String sha256(byte[] bytes) throws IOException {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IOException(e);
        }
    }
}
