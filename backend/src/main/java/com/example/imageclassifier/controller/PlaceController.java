package com.example.imageclassifier.controller;

import com.example.imageclassifier.model.Place;
import com.example.imageclassifier.service.Places;
import java.util.List;
import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Suggestions while the user types where a photo was taken. */
@RestController
@RequestMapping("/api/places")
public class PlaceController {

    private static final int SHOWN = 6;

    private final Places places;

    public PlaceController(Places places) {
        this.places = places;
    }

    @GetMapping
    public Map<String, List<Place>> search(@RequestParam(defaultValue = "") String q) {
        return Map.of("items", places.search(q, SHOWN));
    }
}
