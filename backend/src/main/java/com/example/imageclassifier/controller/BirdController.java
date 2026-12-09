package com.example.imageclassifier.controller;

import com.example.imageclassifier.dto.BirdSummaryDto;
import com.example.imageclassifier.dto.PageResponse;
import com.example.imageclassifier.service.BirdService;
import com.example.imageclassifier.service.PageParams;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/birds")
public class BirdController {

    private final BirdService birds;

    public BirdController(BirdService birds) {
        this.birds = birds;
    }

    /** The stored record is returned as the JSON text it was saved as. */
    @GetMapping("/{id}")
    public ResponseEntity<String> get(@PathVariable String id) {
        return ResponseEntity.ok().contentType(MediaType.APPLICATION_JSON).body(birds.recordJson(id));
    }

    @GetMapping
    public PageResponse<BirdSummaryDto> list(@RequestParam(required = false) String q,
                                             @RequestParam(required = false) String habitat,
                                             @RequestParam(required = false) Integer limit,
                                             @RequestParam(required = false) String cursor) {
        return birds.search(q, habitat, PageParams.of(limit, cursor));
    }
}
