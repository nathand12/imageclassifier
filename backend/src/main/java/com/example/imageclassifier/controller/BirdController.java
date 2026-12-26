package com.example.imageclassifier.controller;

import com.example.imageclassifier.config.AppUserPrincipal;
import com.example.imageclassifier.dto.BirdFilter;
import com.example.imageclassifier.dto.BirdSummaryDto;
import com.example.imageclassifier.dto.PageResponse;
import com.example.imageclassifier.service.BirdService;
import com.example.imageclassifier.service.PageParams;
import java.time.LocalDate;
import java.util.List;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ModelAttribute;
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
    public PageResponse<BirdSummaryDto> list(@AuthenticationPrincipal AppUserPrincipal user,
                                             @ModelAttribute BirdFilter filter,
                                             @RequestParam(required = false) Integer limit,
                                             @RequestParam(required = false) String cursor,
                                             @RequestParam(required = false) Integer page) {
        return birds.search(filter, user.id(), PageParams.of(limit, cursor, page));
    }

    /** Every bird family in the guide, for the filter. */
    @GetMapping("/families")
    public List<String> families() {
        return birds.families();
    }

    /** One bird for the day, the same all day long. With states, one that lives there. */
    @GetMapping("/daily")
    public BirdSummaryDto daily(@RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
                                @RequestParam(required = false) List<String> states) {
        return birds.daily(date, states);
    }
}
