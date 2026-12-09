package com.example.imageclassifier.controller;

import com.example.imageclassifier.config.AppUserPrincipal;
import com.example.imageclassifier.dto.SightingRequest;
import com.example.imageclassifier.dto.SightingsResponse;
import com.example.imageclassifier.service.SightingService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/sightings")
public class SightingController {

    private final SightingService sightings;

    public SightingController(SightingService sightings) {
        this.sightings = sightings;
    }

    @GetMapping
    public SightingsResponse list(@AuthenticationPrincipal AppUserPrincipal user) {
        return new SightingsResponse(sightings.list(user.id()));
    }

    /** The + button. Answers with the whole list so the client never counts by itself. */
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public SightingsResponse add(@AuthenticationPrincipal AppUserPrincipal user,
                                 @Valid @RequestBody SightingRequest request) {
        return new SightingsResponse(sightings.addManual(user.id(), request.speciesId()));
    }

    /** The - button. */
    @DeleteMapping("/latest")
    public SightingsResponse removeLatest(@AuthenticationPrincipal AppUserPrincipal user,
                                          @RequestParam("species_id") String speciesId) {
        return new SightingsResponse(sightings.removeLatestManual(user.id(), speciesId));
    }
}
