package com.example.imageclassifier.service;

import com.example.imageclassifier.controller.ApiException;
import com.example.imageclassifier.dto.BirdSummaryDto;
import com.example.imageclassifier.dto.PageResponse;
import com.example.imageclassifier.repository.SpeciesRepository;
import java.util.Locale;
import org.springframework.stereotype.Service;

@Service
public class BirdService {

    private final SpeciesRepository species;

    public BirdService(SpeciesRepository species) {
        this.species = species;
    }

    /** The stored record as JSON text. It is passed on as it is, never mapped to Java classes. */
    public String recordJson(String id) {
        return species.findDataJson(id.toLowerCase(Locale.ROOT)).orElseThrow(ApiException::notFoundBird);
    }

    public PageResponse<BirdSummaryDto> search(String q, String habitat, PageParams params) {
        String text = q == null ? "" : q.trim();
        String place = habitat == null ? "" : habitat.trim();
        long total = species.countBirds(text, place);
        return new PageResponse<>(species.searchBirds(text, place, params.limit(), params.offset()),
                total, params.nextCursor(total));
    }
}
