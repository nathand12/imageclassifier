package com.example.imageclassifier.service;

import com.example.imageclassifier.config.AppProperties;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeMap;
import java.util.function.BiPredicate;
import java.util.function.ToDoubleBiFunction;

/** Decides which birds on different photos are the same one. No database: only the rules. */
final class BirdMatcher {

    /**
     * @param look the fingerprint, or null
     * @param name the species when the user named the bird or the model was sure; null for an unsure bird
     * @param open unsure, and the user gave no name
     * @param not  the species the user said no to, or null
     */
    record Bird(long id, long photoId, float[] look, String guess, String name, boolean open, String not) {}

    /** Two photos the user wants to keep apart; a is the lower id. */
    record Refused(long a, long b) {
        static Refused of(long one, long two) {
            return new Refused(Math.min(one, two), Math.max(one, two));
        }
    }

    static final double NO_MATCH = -2;

    private final AppProperties.Bursts limits;

    BirdMatcher(AppProperties.Bursts limits) {
        this.limits = limits;
    }

    /** 1 is the same picture; birds of different species are mostly under 0.4. */
    static double alike(Bird a, Bird b) {
        if (a.look() == null || b.look() == null || a.look().length != b.look().length) {
            return 0;
        }
        double sum = 0;
        for (int i = 0; i < a.look().length; i++) {
            sum += a.look()[i] * b.look()[i];
        }
        return sum;
    }

    private static boolean namesDiffer(Bird a, Bird b) {
        return a.name() != null && b.name() != null && !a.name().equals(b.name());
    }

    private static boolean sameGuess(Bird a, Bird b) {
        return Objects.equals(a.name() != null ? a.name() : a.guess(), b.name() != null ? b.name() : b.guess());
    }

    /** Clear enough to share a name within a burst without asking. Answers how alike they are, or NO_MATCH. */
    double clear(Bird a, Bird b) {
        double alike = alike(a, b);
        return !namesDiffer(a, b) && alike >= (sameGuess(a, b) ? limits.alikeSameGuess() : limits.alike()) ? alike : NO_MATCH;
    }

    /** Within a group the user made, the photos are the same bird: a likely match is enough. */
    double likely(Bird a, Bird b) {
        double alike = alike(a, b);
        return !namesDiffer(a, b) && (sameGuess(a, b) || alike >= limits.doubtful()) ? alike : NO_MATCH;
    }

    /** Worth asking the user whether these photos, from different bursts, belong together. */
    boolean worthAsking(Bird a, Bird b) {
        return !namesDiffer(a, b) && alike(a, b) >= limits.alikeLater();
    }

    /**
     * Sorts the birds into sets that are one bird, the most alike first. A set never has two birds of
     * one photo or two different names, and never brings two refused photos together.
     */
    static List<List<Bird>> sets(List<Bird> birds, ToDoubleBiFunction<Bird, Bird> match, Set<Refused> refused) {
        record Pair(Bird a, Bird b, double alike) {}
        List<Pair> pairs = new ArrayList<>();
        for (int i = 0; i < birds.size(); i++) {
            for (int j = i + 1; j < birds.size(); j++) {
                Bird a = birds.get(i);
                Bird b = birds.get(j);
                double alike = a.photoId() == b.photoId() ? NO_MATCH : match.applyAsDouble(a, b);
                if (alike != NO_MATCH) {
                    pairs.add(new Pair(a, b, alike));
                }
            }
        }
        pairs.sort(Comparator.comparingDouble(Pair::alike).reversed()
                .thenComparingLong(pair -> pair.a().id()).thenComparingLong(pair -> pair.b().id()));

        Map<Long, List<Bird>> setOf = new HashMap<>();
        birds.forEach(bird -> setOf.put(bird.id(), new ArrayList<>(List.of(bird))));
        Parts photos = new Parts(birds.stream().map(Bird::photoId).toList());
        for (Pair pair : pairs) {
            List<Bird> one = setOf.get(pair.a().id());
            List<Bird> two = setOf.get(pair.b().id());
            if (one == two || !fit(one, two) || !photos.join(pair.a().photoId(), pair.b().photoId(), refused)) {
                continue;
            }
            one.addAll(two);
            two.forEach(bird -> setOf.put(bird.id(), one));
        }
        return birds.stream().map(bird -> setOf.get(bird.id())).distinct().toList();
    }

    private static boolean fit(List<Bird> one, List<Bird> two) {
        return one.stream().allMatch(a -> two.stream().allMatch(b -> a.photoId() != b.photoId() && !namesDiffer(a, b)));
    }

    /**
     * The name for the unsure birds of a set, by bird id. None when the set has no sure bird, or when
     * an unsure bird looks just as much like a sure bird of another species on these photos.
     */
    static Map<Long, String> names(List<Bird> set, List<Bird> group, BiPredicate<Bird, Bird> looksLike) {
        String name = set.stream().map(Bird::name).filter(Objects::nonNull).findFirst().orElse(null);
        Map<Long, String> names = new HashMap<>();
        if (name == null) {
            return names;
        }
        for (Bird bird : set) {
            boolean doubt = group.stream().anyMatch(other -> other.name() != null && !other.name().equals(name)
                    && other.photoId() != bird.photoId() && looksLike.test(bird, other));
            if (bird.open() && !doubt && !name.equals(bird.not())) {
                names.put(bird.id(), name);
            }
        }
        return names;
    }

    /** Things that belong together, joined step by step. */
    static final class Parts {
        private final Map<Long, Set<Long>> partOf = new HashMap<>();

        Parts(Collection<Long> ids) {
            ids.forEach(id -> partOf.computeIfAbsent(id, key -> new HashSet<>(Set.of(key))));
        }

        /** Answers false, and changes nothing, when that would bring a refused pair together. */
        boolean join(long a, long b, Set<Refused> refused) {
            Set<Long> one = partOf.get(a);
            Set<Long> two = partOf.get(b);
            if (one == two) {
                return true;
            }
            if (!refused.isEmpty() && one.stream().anyMatch(x -> two.stream().anyMatch(y -> refused.contains(Refused.of(x, y))))) {
                return false;
            }
            one.addAll(two);
            two.forEach(id -> partOf.put(id, one));
            return true;
        }

        /** The parts with two or more members, by their lowest id. */
        Map<Long, Set<Long>> joined() {
            Map<Long, Set<Long>> result = new TreeMap<>();
            partOf.values().stream().filter(part -> part.size() > 1).forEach(part -> result.put(part.stream().min(Long::compare).orElseThrow(), part));
            return result;
        }
    }
}
