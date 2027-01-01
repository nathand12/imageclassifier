package com.example.imageclassifier.service;

import com.example.imageclassifier.dto.ClassifyResponse.Guess;
import com.example.imageclassifier.model.Detection;
import com.example.imageclassifier.model.Photo;
import com.example.imageclassifier.model.User;
import com.example.imageclassifier.repository.DetectionRepository;
import com.example.imageclassifier.repository.PhotoRepository;
import com.example.imageclassifier.repository.SpeciesRepository;
import com.example.imageclassifier.repository.UserRepository;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * Puts the birds that are regularly seen where the photo was taken before the ones that are not, so
 * that an unsure bird is a local one until the user says otherwise. The others stay in the list.
 *
 * Only the order changes, never a confidence, so a bird does not become a sure one by where it was
 * seen. And because the confidences stay, the model's own order can always be found again.
 */
@Service
public class LocalGuesses {

    private static final Logger log = LoggerFactory.getLogger(LocalGuesses.class);
    private static final TypeReference<List<Guess>> GUESSES = new TypeReference<>() {};

    private final DetectionRepository detections;
    private final PhotoRepository photos;
    private final UserRepository users;
    private final SpeciesRepository species;
    private final Places places;
    private final BurstGroups bursts;
    private final TransactionTemplate transaction;
    private final JsonMapper json;

    public LocalGuesses(DetectionRepository detections, PhotoRepository photos, UserRepository users, SpeciesRepository species,
                        Places places, BurstGroups bursts, TransactionTemplate transaction, JsonMapper json) {
        this.detections = detections;
        this.photos = photos;
        this.users = users;
        this.species = species;
        this.places = places;
        this.bursts = bursts;
        this.transaction = transaction;
        this.json = json;
    }

    /** Birds that were found before the app did this, or with an older species file. Changes nothing when all is in order. */
    @EventListener(ApplicationReadyEvent.class)
    public void updateAll() {
        for (User user : users.findAll()) {
            try {
                transaction.executeWithoutResult(status -> update(user.getId()));
            } catch (RuntimeException e) {
                log.error("Ordering the guesses of user {} failed", user.getId(), e);
            }
        }
    }

    /** Saves where the user looks for birds, and uses it for the birds that still wait for an answer. */
    @Transactional
    public void setHome(long userId, List<String> states) {
        bursts.lock(userId);
        User user = users.findById(userId).orElseThrow();
        String home = String.join(",", states);
        if (!home.equals(user.getHomeStates())) {
            user.setHomeStates(home);
            users.saveAndFlush(user);
            update(userId);
        }
    }

    /** After the place of a photo changed. */
    @Transactional
    public void update(Photo photo) {
        bursts.lock(photo.getUserId());
        update(photo.getUserId(), detections.findByPhotoIdInOrderByIdAsc(List.of(photo.getId())));
    }

    private void update(long userId) {
        bursts.lock(userId); // an answer of the user at this moment must not get lost
        update(userId, detections.findUnanswered(userId));
    }

    private void update(long userId, List<Detection> birds) {
        Map<Long, Photo> photoOf = photos.findAllById(birds.stream().map(Detection::getPhotoId).collect(Collectors.toSet()))
                .stream().collect(Collectors.toMap(Photo::getId, Function.identity()));
        List<String> home = homeOf(userId);
        Map<List<String>, List<Detection>> byStates = birds.stream()
                .collect(Collectors.groupingBy(bird -> statesOf(photoOf.get(bird.getPhotoId()), home)));
        Set<Long> changed = new HashSet<>();
        byStates.forEach((states, there) -> {
            Map<Detection, List<Guess>> guesses = new HashMap<>();
            there.forEach(bird -> guesses.put(bird, json.readValue(bird.getTopK(), GUESSES)));
            Set<String> local = localAmong(guesses.values().stream().flatMap(List::stream).toList(), states);
            guesses.forEach((bird, old) -> {
                if (reorder(bird, old, local)) {
                    changed.add(bird.getPhotoId());
                }
            });
        });
        if (!changed.isEmpty()) {
            log.info("Put the local birds first on {} photos", changed.size());
            bursts.update(userId, changed); // birds with the same first guess are easier to match
        }
    }

    /** Orders the guesses of one bird. The caller saves it. */
    void order(Photo photo, Detection bird) {
        List<Guess> guesses = json.readValue(bird.getTopK(), GUESSES);
        reorder(bird, guesses, localAmong(guesses, statesOf(photo, homeOf(photo.getUserId()))));
    }

    /** A sure bird and an answered one stay as they are. */
    private boolean reorder(Detection bird, List<Guess> old, Set<String> local) {
        if (!bird.isUnanswered()) {
            return false;
        }
        List<Guess> ordered = old.stream().sorted(
                Comparator.comparing((Guess guess) -> !local.contains(PhotoMapper.idOf(guess.label())))
                        .thenComparing(Guess::confidence, Comparator.reverseOrder())).toList();
        if (ordered.equals(old)) {
            return false;
        }
        bird.setTopLabel(ordered.get(0).label());
        bird.setTopConfidence(ordered.get(0).confidence());
        bird.setTopK(json.writeValueAsString(ordered));
        return true;
    }

    private Set<String> localAmong(Collection<Guess> guesses, List<String> states) {
        return states.isEmpty() ? Set.of()
                : species.regularIn(guesses.stream().map(guess -> PhotoMapper.idOf(guess.label())).collect(Collectors.toSet()), states);
    }

    /** The photo's own place counts. Only a photo without one was probably taken near home. */
    private List<String> statesOf(Photo photo, List<String> home) {
        return photo.getPlace() == null ? home : places.statesOf(photo.getPlace());
    }

    private List<String> homeOf(long userId) {
        String home = users.findById(userId).map(User::getHomeStates).orElse("");
        return home.isEmpty() ? List.of() : List.of(home.split(","));
    }
}
