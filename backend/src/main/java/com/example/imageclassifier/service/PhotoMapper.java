package com.example.imageclassifier.service;

import com.example.imageclassifier.dto.BoxDto;
import com.example.imageclassifier.dto.ClassifyResponse;
import com.example.imageclassifier.dto.ColorsDto;
import com.example.imageclassifier.dto.ConfirmedDto;
import com.example.imageclassifier.dto.DetectionDto;
import com.example.imageclassifier.dto.PhotoDto;
import com.example.imageclassifier.dto.PhotoSummaryDto;
import com.example.imageclassifier.dto.TopGuessDto;
import com.example.imageclassifier.model.Detection;
import com.example.imageclassifier.model.Photo;
import com.example.imageclassifier.model.ReviewStatus;
import com.example.imageclassifier.model.SpeciesInfo;
import com.example.imageclassifier.repository.DetectionRepository;
import com.example.imageclassifier.repository.SpeciesRepository;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.stereotype.Component;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * Turns database rows into the JSON shapes the API returns. It loads the detections of many photos
 * with one query and the species details with one more, so a list of 100 photos stays quick.
 */
@Component
public class PhotoMapper {

    private static final TypeReference<List<ClassifyResponse.Guess>> GUESSES = new TypeReference<>() {};

    private final DetectionRepository detections;
    private final SpeciesRepository species;
    private final JsonMapper json;

    public PhotoMapper(DetectionRepository detections, SpeciesRepository species, JsonMapper json) {
        this.detections = detections;
        this.species = species;
        this.json = json;
    }

    public PhotoDto toDto(Photo photo) {
        return toDtos(List.of(photo)).get(0);
    }

    public List<PhotoDto> toDtos(List<Photo> photos) {
        Map<Long, List<Detection>> byPhoto = detectionsByPhoto(photos);
        Map<String, SpeciesInfo> speciesById = speciesFor(byPhoto.values().stream().flatMap(List::stream).toList());
        return photos.stream()
                .map(photo -> new PhotoDto(
                        photo.getId(),
                        photo.getOriginalName(),
                        photo.getUploadedAt().truncatedTo(ChronoUnit.SECONDS),
                        photo.getTakenAt(),
                        photo.getCamera(),
                        photo.getWidth(),
                        photo.getHeight(),
                        photo.getStatus().name(),
                        photo.getModelVersion(),
                        byPhoto.get(photo.getId()).stream().map(d -> toDetectionDto(d, speciesById)).toList()))
                .toList();
    }

    public DetectionDto toDetectionDto(Detection detection) {
        return toDetectionDto(detection, speciesFor(List.of(detection)));
    }

    public List<PhotoSummaryDto> toSummaries(List<Photo> photos) {
        Map<Long, List<Detection>> byPhoto = detectionsByPhoto(photos);
        Map<String, SpeciesInfo> speciesById = speciesFor(byPhoto.values().stream().flatMap(List::stream).toList());
        List<PhotoSummaryDto> result = new ArrayList<>();
        for (Photo photo : photos) {
            List<Detection> live = byPhoto.get(photo.getId()).stream()
                    .filter(d -> d.getReviewStatus() != ReviewStatus.REJECTED)
                    .toList();
            // The "lead bird" is the first detection that is not rejected.
            Detection lead = live.isEmpty() ? null : live.get(0);
            String commonName = null;
            String speciesId = null;
            ColorsDto colors = null;
            String reviewStatus = null;
            if (lead != null) {
                DetectionDto dto = toDetectionDto(lead, speciesById);
                reviewStatus = dto.reviewStatus();
                if (dto.confirmed() != null) {
                    commonName = dto.confirmed().commonName();
                    speciesId = dto.confirmed().speciesId();
                    colors = dto.confirmed().colors();
                } else {
                    TopGuessDto best = dto.top().get(0);
                    commonName = best.commonName();
                    speciesId = best.speciesId();
                    colors = best.colors();
                }
            }
            result.add(new PhotoSummaryDto(photo.getId(), photo.getOriginalName(),
                    photo.getUploadedAt().truncatedTo(ChronoUnit.SECONDS), photo.getStatus().name(),
                    live.size(), commonName, speciesId, colors, reviewStatus));
        }
        return result;
    }

    // ---- details -----------------------------------------------------------------------------

    private DetectionDto toDetectionDto(Detection d, Map<String, SpeciesInfo> speciesById) {
        List<TopGuessDto> top = readGuesses(d).stream().map(guess -> {
            String id = idOf(guess.label());
            SpeciesInfo info = speciesById.get(id);
            return new TopGuessDto(guess.label(), guess.commonName(), guess.confidence(),
                    info == null ? null : info.id(),
                    info == null ? guess.label().replace('_', ' ') : info.scientificName(),
                    info == null ? ColorsDto.empty() : info.colors());
        }).toList();

        SpeciesInfo confirmedInfo = d.getConfirmedSpecies() == null ? null : speciesById.get(d.getConfirmedSpecies());
        ConfirmedDto confirmed = confirmedInfo == null ? null
                : new ConfirmedDto(confirmedInfo.id(), confirmedInfo.commonName(), confirmedInfo.scientificName(),
                        confirmedInfo.colors());

        return new DetectionDto(d.getId(), d.getPhotoId(),
                new BoxDto(d.getBoxX1(), d.getBoxY1(), d.getBoxX2(), d.getBoxY2()),
                d.getDetectorConfidence(), d.isNeedsReview(),
                top.isEmpty() ? null : top.get(0).speciesId(),
                top, d.getReviewStatus().name(), d.getConfirmedSpecies(), confirmed);
    }

    private List<ClassifyResponse.Guess> readGuesses(Detection d) {
        return json.readValue(d.getTopK(), GUESSES);
    }

    /** The species id of a label: the label in lower case. */
    public static String idOf(String label) {
        return label.toLowerCase(Locale.ROOT);
    }

    private Map<Long, List<Detection>> detectionsByPhoto(List<Photo> photos) {
        List<Long> ids = photos.stream().map(Photo::getId).toList();
        Map<Long, List<Detection>> byPhoto = detections.findByPhotoIdInOrderByIdAsc(ids).stream()
                .collect(Collectors.groupingBy(Detection::getPhotoId));
        for (Long id : ids) {
            byPhoto.computeIfAbsent(id, key -> List.of());
        }
        return byPhoto;
    }

    private Map<String, SpeciesInfo> speciesFor(Collection<Detection> all) {
        Set<String> ids = new HashSet<>();
        for (Detection d : all) {
            readGuesses(d).forEach(guess -> ids.add(idOf(guess.label())));
            if (d.getConfirmedSpecies() != null) {
                ids.add(d.getConfirmedSpecies());
            }
        }
        return species.findInfos(ids);
    }
}
