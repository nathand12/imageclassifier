package com.example.imageclassifier.service;

import com.example.imageclassifier.dto.BirdTagDto;
import com.example.imageclassifier.dto.BoxDto;
import com.example.imageclassifier.dto.ClassifyResponse;
import com.example.imageclassifier.dto.ColorsDto;
import com.example.imageclassifier.dto.ConfirmedDto;
import com.example.imageclassifier.dto.DetectionDto;
import com.example.imageclassifier.dto.GroupBirdDto;
import com.example.imageclassifier.dto.PhotoDto;
import com.example.imageclassifier.dto.PhotoSummaryDto;
import com.example.imageclassifier.dto.ReviewItemDto;
import com.example.imageclassifier.dto.TopGuessDto;
import com.example.imageclassifier.model.Detection;
import com.example.imageclassifier.model.Photo;
import com.example.imageclassifier.model.ReviewStatus;
import com.example.imageclassifier.model.SpeciesInfo;
import com.example.imageclassifier.repository.DetectionRepository;
import com.example.imageclassifier.repository.PhotoRepository;
import com.example.imageclassifier.repository.SpeciesRepository;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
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

    private final PhotoRepository photoRows;
    private final DetectionRepository detections;
    private final SpeciesRepository species;
    private final JsonMapper json;

    public PhotoMapper(PhotoRepository photoRows, DetectionRepository detections, SpeciesRepository species, JsonMapper json) {
        this.photoRows = photoRows;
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
        Map<Long, Long> groupSizes = groupSizes(photos);
        return photos.stream()
                .map(photo -> new PhotoDto(
                        photo.getId(),
                        photo.getOriginalName(),
                        photo.getUploadedAt().truncatedTo(ChronoUnit.SECONDS),
                        photo.getTakenAt(),
                        photo.getCamera(),
                        photo.getPlace(),
                        photo.getWidth(),
                        photo.getHeight(),
                        photo.getStatus().name(),
                        photo.getModelVersion(),
                        byPhoto.get(photo.getId()).stream().map(d -> toDetectionDto(d, speciesById)).toList(),
                        linkOf(photo), photo.getGroupId(), sizeOf(photo, groupSizes), photo.getSuggestionId()))
                .toList();
    }

    /** The birds of a review queue. {@code photos} holds the photo of every one of them. */
    public List<ReviewItemDto> toReviewItems(List<Detection> birds, Map<Long, Photo> photos) {
        Map<String, SpeciesInfo> speciesById = speciesFor(birds);
        Map<Long, List<Detection>> sameBird = sameBirds(birds);
        return birds.stream().map(bird -> {
            Photo photo = photos.get(bird.getPhotoId());
            DetectionDto dto = toDetectionDto(bird, speciesById);
            List<Detection> waiting = waitingWith(bird, sameBird.get(bird.getSameBirdId()));
            return new ReviewItemDto(dto, BirdCropper.area(dto.box(), photo.getWidth(), photo.getHeight()),
                    photo.getOriginalName(), photo.getWidth(), photo.getHeight(), photo.getUploadedAt(), photo.getTakenAt(),
                    photo.getPlace(), linkOf(photo), waiting.stream().map(Detection::getPhotoId).toList(),
                    waiting.stream().map(Detection::getId).toList());
        }).toList();
    }

    private Map<Long, List<Detection>> sameBirds(List<Detection> birds) {
        Set<Long> ids = birds.stream().map(Detection::getSameBirdId).filter(Objects::nonNull).collect(Collectors.toSet());
        return ids.isEmpty() ? new HashMap<>() : detections.findBySameBirdIdIn(ids).stream()
                .collect(Collectors.groupingBy(Detection::getSameBirdId));
    }

    /** This bird, then the same bird on the other photos of its group that are in the same list. */
    private static List<Detection> waitingWith(Detection bird, List<Detection> same) {
        List<Detection> all = new ArrayList<>(List.of(bird));
        String name = bird.getConfirmedSpecies();
        if (same != null && (bird.waits() || name != null)) {
            same.stream().filter(other -> !other.getId().equals(bird.getId()))
                    .filter(other -> name == null ? other.waits() : name.equals(other.getConfirmedSpecies()))
                    .sorted(Comparator.comparing(Detection::getPhotoId)).forEach(all::add);
        }
        return all;
    }

    private static String linkOf(Photo photo) {
        return photo.isLinked() ? photo.getContentSha256() : null;
    }

    public DetectionDto toDetectionDto(Detection detection) {
        return toDetectionDto(detection, speciesFor(List.of(detection)));
    }

    public List<PhotoSummaryDto> toSummaries(List<Photo> photos) {
        return toSummaries(photos, Map.of());
    }

    /** Cards that stand for a whole group say what is on all of its photos. */
    public List<PhotoSummaryDto> toCards(List<Photo> covers) {
        Set<Long> groups = covers.stream().map(Photo::getGroupId).filter(Objects::nonNull).collect(Collectors.toSet());
        if (groups.isEmpty()) {
            return toSummaries(covers);
        }
        Map<Long, Long> groupOf = photoRows.findByGroupIdIn(groups).stream().collect(Collectors.toMap(Photo::getId, Photo::getGroupId));
        Map<Long, List<PhotoSummaryDto>> members = toSummaries(photoRows.findAllById(groupOf.keySet())).stream()
                .collect(Collectors.groupingBy(photo -> groupOf.get(photo.id())));
        Map<Long, List<GroupBirdDto>> birds = new HashMap<>();
        members.forEach((group, photos) -> birds.put(group, birdsOn(photos)));
        return toSummaries(covers, birds);
    }

    /** The sure species first, and what is on most photos first. */
    private static List<GroupBirdDto> birdsOn(List<PhotoSummaryDto> photos) {
        record Seen(GroupBirdDto bird, int photos) {}
        Map<String, Seen> found = new HashMap<>();
        for (PhotoSummaryDto photo : photos) {
            photo.birds().stream().collect(Collectors.groupingBy(bird -> bird.speciesId() == null ? bird.name() : bird.speciesId())).forEach((key, same) -> {
                BirdTagDto first = same.get(0);
                boolean unsure = same.stream().allMatch(b -> b.needsReview() && !b.fromGroup() && b.reviewStatus().equals(ReviewStatus.UNREVIEWED.name()));
                found.merge(key, new Seen(new GroupBirdDto(first.name(), first.speciesId(), first.colors(), same.size(), unsure), 1),
                        (a, b) -> new Seen(new GroupBirdDto(a.bird().name(), a.bird().speciesId(), a.bird().colors(), Math.max(a.bird().count(), b.bird().count()),
                                a.bird().unsure() && b.bird().unsure()), a.photos() + 1));
            });
        }
        return found.values().stream().sorted(Comparator.comparing((Seen seen) -> seen.bird().unsure())
                .thenComparing(Seen::photos, Comparator.reverseOrder()).thenComparing(seen -> seen.bird().name())).map(Seen::bird).toList();
    }

    private List<PhotoSummaryDto> toSummaries(List<Photo> photos, Map<Long, List<GroupBirdDto>> groupBirds) {
        Map<Long, List<Detection>> byPhoto = detectionsByPhoto(photos);
        Map<String, SpeciesInfo> speciesById = speciesFor(byPhoto.values().stream().flatMap(List::stream).toList());
        Map<Long, Long> groupSizes = groupSizes(photos);
        List<PhotoSummaryDto> result = new ArrayList<>();
        for (Photo photo : photos) {
            List<Detection> live = byPhoto.get(photo.getId()).stream()
                    .filter(d -> !d.getReviewStatus().isSetAside())
                    .toList();
            List<BirdTagDto> birds = live.stream().map(d -> toTag(toDetectionDto(d, speciesById))).toList();
            // The "lead bird" is the first detection that is not rejected.
            BirdTagDto lead = birds.isEmpty() ? null : birds.get(0);
            result.add(new PhotoSummaryDto(photo.getId(), photo.getOriginalName(),
                    photo.getUploadedAt().truncatedTo(ChronoUnit.SECONDS), photo.getTakenAt(), photo.getPlace(),
                    photo.getWidth(), photo.getHeight(), photo.getStatus().name(), birds.size(),
                    lead == null ? null : lead.name(), lead == null ? null : lead.speciesId(),
                    lead == null ? null : lead.colors(), lead == null ? null : lead.reviewStatus(), birds, linkOf(photo),
                    photo.getGroupId(), sizeOf(photo, groupSizes),
                    photo.getGroupId() == null ? null : groupBirds.get(photo.getGroupId()),
                    byPhoto.get(photo.getId()).stream().filter(d -> d.getReviewStatus() == ReviewStatus.TOO_BLURRY).count()));
        }
        return result;
    }

    private static long sizeOf(Photo photo, Map<Long, Long> groupSizes) {
        return photo.getGroupId() == null ? 1 : groupSizes.getOrDefault(photo.getGroupId(), 1L);
    }

    private Map<Long, Long> groupSizes(List<Photo> photos) {
        Set<Long> ids = photos.stream().map(Photo::getGroupId).filter(Objects::nonNull).collect(Collectors.toSet());
        return ids.isEmpty() ? Map.of() : photoRows.groupSizes(ids).stream()
                .collect(Collectors.toMap(PhotoRepository.GroupSize::getGroupId, PhotoRepository.GroupSize::getPhotos));
    }

    /** The user's species when there is one, else the one of the group, else the model's best guess. */
    private static BirdTagDto toTag(DetectionDto d) {
        ConfirmedDto confirmed = d.confirmed() != null ? d.confirmed() : d.fromGroup();
        TopGuessDto best = d.top().get(0);
        return new BirdTagDto(d.id(), confirmed != null ? confirmed.speciesId() : best.speciesId(),
                confirmed != null ? confirmed.commonName() : best.commonName(), d.box(),
                confirmed != null ? confirmed.colors() : best.colors(), d.reviewStatus(), d.needsReview(),
                d.fromGroup() != null);
    }

    // ---- details -----------------------------------------------------------------------------

    private DetectionDto toDetectionDto(Detection d, Map<String, SpeciesInfo> speciesById) {
        List<TopGuessDto> top = readGuesses(d).stream().map(guess -> {
            String id = idOf(guess.label());
            SpeciesInfo info = speciesById.get(id);
            return new TopGuessDto(guess.label(), guess.commonName(), guess.confidence(),
                    info == null ? null : info.id(),
                    info == null ? guess.label().replace('_', ' ') : info.scientificName(),
                    info == null ? ColorsDto.empty() : info.colors(),
                    info == null ? null : info.photo());
        }).toList();

        ConfirmedDto confirmed = named(d.getConfirmedSpecies(), speciesById);
        ConfirmedDto fromGroup = d.isNamedByGroup() ? named(d.getGroupSpecies(), speciesById) : null;

        return new DetectionDto(d.getId(), d.getPhotoId(),
                new BoxDto(d.getBoxX1(), d.getBoxY1(), d.getBoxX2(), d.getBoxY2()),
                d.getDetectorConfidence(), d.isUnsure(),
                top.isEmpty() ? null : top.get(0).speciesId(),
                top, d.getReviewStatus().name(), d.getConfirmedSpecies(), confirmed, fromGroup, d.isNotSure(),
                d.getWrongSpecies());
    }

    private static ConfirmedDto named(String speciesId, Map<String, SpeciesInfo> speciesById) {
        SpeciesInfo info = speciesId == null ? null : speciesById.get(speciesId);
        return info == null ? null : new ConfirmedDto(info.id(), info.commonName(), info.scientificName(), info.colors());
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
            if (d.getGroupSpecies() != null) {
                ids.add(d.getGroupSpecies());
            }
        }
        return species.findInfos(ids);
    }
}
