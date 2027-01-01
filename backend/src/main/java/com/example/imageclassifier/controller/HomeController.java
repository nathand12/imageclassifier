package com.example.imageclassifier.controller;

import com.example.imageclassifier.config.AppUserPrincipal;
import com.example.imageclassifier.service.LocalGuesses;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Where the user looks for birds: it decides which guess comes first on photos without a place. */
@RestController
@RequestMapping("/api/home")
public class HomeController {

    /** @param states codes of states and provinces; empty when the user chose none */
    public record HomeRequest(@NotNull @Size(max = 64) List<@NotNull @Pattern(regexp = "[A-Z]{2}") String> states) {}

    private final LocalGuesses guesses;

    public HomeController(LocalGuesses guesses) {
        this.guesses = guesses;
    }

    @PatchMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void change(@AuthenticationPrincipal AppUserPrincipal user, @Valid @RequestBody HomeRequest request) {
        guesses.setHome(user.id(), request.states());
    }
}
