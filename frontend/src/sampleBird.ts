import type { Bird } from './types';

export const northernCardinal: Bird = {
    // Same id format as the classifier's labels (species-data/species_list.txt),
    // so a prediction can be matched straight to this record.
    id: "Cardinalis_cardinalis",
    name: "Northern Cardinal",
    theme: "#C41E3A",
    habitat: ["thicket", "woodland"],
    description:
        "A crested songbird with a thick, cone-shaped orange bill. Males are bright red " +
        "with a black face mask; females are warm tan with red-tinged wings, tail and crest.",
    found: "Backyard feeders, hedges, forest edges and overgrown fields",
    size: "21–23 cm (8.3–9.1 in)",
    lifeSpan: 3,
    range: [
        "Eastern & central United States",
        "Southeastern Canada",
        "Mexico",
        "Belize & northern Guatemala",
    ],
    fieldTip:
        "Listen for a loud, clear whistled 'cheer-cheer-cheer' or 'birdy-birdy-birdy'. " +
        "Females are easy to miss — look for the same orange bill and crest.",
};
