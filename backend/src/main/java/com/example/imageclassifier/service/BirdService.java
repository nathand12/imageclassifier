package com.example.imageclassifier.service;

import com.example.imageclassifier.controller.ApiException;
import com.example.imageclassifier.dto.BirdFilter;
import com.example.imageclassifier.dto.BirdSummaryDto;
import com.example.imageclassifier.dto.PageResponse;
import com.example.imageclassifier.repository.SpeciesRepository;
import java.time.LocalDate;
import java.util.List;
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

    public PageResponse<BirdSummaryDto> search(BirdFilter filter, long userId, PageParams params) {
        long total = species.countBirds(filter, userId);
        return new PageResponse<>(species.searchBirds(filter, userId, params.limit(), params.offset()),
                total, params.nextCursor(total));
    }

    public List<String> families() {
        return species.families();
    }

    public BirdSummaryDto daily(LocalDate date, List<String> states) {
        BirdFilter filter = new BirdFilter(null, null, states, null, null, null, null, null);
        return species.dailyBird(date, filter.states())
                .or(() -> species.dailyBird(date, List.of()))
                .orElseThrow(ApiException::notFoundBird);
    }
}
