package com.example.imageclassifier.service;

import com.example.imageclassifier.model.Place;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.stream.Stream;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;

/**
 * The towns of the USA and Canada (places.tsv, largest first). Everything is looked up in this
 * list, so where a photo was taken is never sent to a map service.
 */
@Component
public class Places {

    private static final double KM_PER_DEGREE = 111.2;
    private static final double NEAR_KM = 150;

    private record Entry(Place place, String searchName) {}

    private final List<Entry> entries;

    public Places() {
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(
                new ClassPathResource("places.tsv").getInputStream(), StandardCharsets.UTF_8))) {
            entries = reader.lines().filter(line -> !line.startsWith("#")).map(Places::parse).toList();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private static Entry parse(String line) {
        String[] parts = line.split("\t");
        Place place = new Place(parts[0], Double.parseDouble(parts[1]), Double.parseDouble(parts[2]));
        return new Entry(place, simplify(parts[0]));
    }

    /** Towns whose name starts with the text, then places that contain it ("ontario"). */
    public List<Place> search(String text, int limit) {
        String wanted = simplify(text);
        if (wanted.isBlank()) {
            return List.of();
        }
        return Stream.concat(
                        entries.stream().filter(e -> e.searchName().startsWith(wanted)),
                        entries.stream().filter(e -> !e.searchName().startsWith(wanted) && e.searchName().contains(wanted)))
                .limit(limit).map(Entry::place).toList();
    }

    public Optional<Place> byName(String name) {
        return entries.stream().map(Entry::place).filter(place -> place.name().equalsIgnoreCase(name.trim())).findFirst();
    }

    /** What to call a GPS point: the nearest town, or its coordinates when no town is near. */
    public Place describe(double latitude, double longitude) {
        double shrink = Math.cos(Math.toRadians(latitude)); // a degree east is shorter further north
        Place nearest = null;
        double best = NEAR_KM / KM_PER_DEGREE;
        for (Entry entry : entries) {
            Place place = entry.place();
            double distance = Math.hypot(place.latitude() - latitude, (place.longitude() - longitude) * shrink);
            if (distance < best) {
                best = distance;
                nearest = place;
            }
        }
        String name = nearest != null ? nearest.name() : String.format(Locale.ROOT, "%.2f, %.2f", latitude, longitude);
        return new Place(name, latitude, longitude);
    }

    // "Québec" -> "quebec", "St. John's, " -> "st johns "
    private static String simplify(String text) {
        return Normalizer.normalize(text, Normalizer.Form.NFD).replaceAll("\\p{M}", "")
                .toLowerCase(Locale.ROOT).replaceAll("['’.]", "").replaceAll("[^a-z0-9]+", " ").stripLeading();
    }
}
