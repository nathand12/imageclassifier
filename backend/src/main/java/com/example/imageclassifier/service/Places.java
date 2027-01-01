package com.example.imageclassifier.service;

import com.example.imageclassifier.model.Place;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Collectors;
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
    private static final Map<String, String> STATE_CODES = Arrays.stream((
            "AL Alabama|AK Alaska|AZ Arizona|AR Arkansas|CA California|CO Colorado|CT Connecticut|"
            + "DE Delaware|FL Florida|GA Georgia|HI Hawaii|ID Idaho|IL Illinois|IN Indiana|IA Iowa|KS Kansas|"
            + "KY Kentucky|LA Louisiana|ME Maine|MD Maryland|MA Massachusetts|MI Michigan|MN Minnesota|"
            + "MS Mississippi|MO Missouri|MT Montana|NE Nebraska|NV Nevada|NH New Hampshire|NJ New Jersey|"
            + "NM New Mexico|NY New York|NC North Carolina|ND North Dakota|OH Ohio|OK Oklahoma|OR Oregon|"
            + "PA Pennsylvania|RI Rhode Island|SC South Carolina|SD South Dakota|TN Tennessee|TX Texas|UT Utah|"
            + "VT Vermont|VA Virginia|WA Washington|WV West Virginia|WI Wisconsin|WY Wyoming|AB Alberta|"
            + "BC British Columbia|MB Manitoba|NB New Brunswick|NL Newfoundland and Labrador|"
            + "NT Northwest Territories|NS Nova Scotia|NU Nunavut|ON Ontario|PE Prince Edward Island|QC Quebec|"
            + "SK Saskatchewan|YT Yukon").split("\\|"))
            .collect(Collectors.toMap(entry -> entry.substring(3), entry -> entry.substring(0, 2)));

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

    /** The code of the state or province in "Miami, Florida, USA"; empty for a point far from every town. */
    public List<String> statesOf(String placeName) {
        String[] parts = placeName.split(", ");
        String state = parts.length < 3 ? "" : parts[parts.length - 2];
        // The species data has no numbers of its own for the capital.
        return state.equals("District of Columbia") ? List.of("MD", "VA") : Stream.ofNullable(STATE_CODES.get(state)).toList();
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
