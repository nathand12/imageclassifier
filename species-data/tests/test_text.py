from species_info import text as tx

ROBIN = """The American robin (Turdus migratorius) is a migratory bird of the true thrush genus.
It is widely distributed throughout North America.

== Description ==
The eastern subspecies (T. m. migratorius) is 23 to 28 cm (9.1 to 11.0 in) long with a wingspan ranging from 31 to 41 cm (12 to 16 in). Among standard measurements, the wing chord is 11.5 to 14.5 cm (4.5 to 5.7 in) and the tarsus is 2.9 to 3.3 cm. The throat is white with black streaks, and the belly and undertail coverts are white. The adult has a brown back and a reddish-orange breast.
Females tend to be duller in color than males, with a brown tint to the head. Juveniles are paler in color than adult males and have dark spots on their breasts.

=== Plumage ===
The head varies from jet black to gray, with white eye arcs.

== Distribution and habitat ==
The species breeds throughout most of North America. The breeding habitat is woodland and more open farmland.
"""


def test_split_sections_includes_subsections():
    sections = tx.split_sections(ROBIN)
    assert sections["lead"].startswith("The American robin")
    assert "white eye arcs" in sections["description"]  # from the === Plumage === child
    assert "white eye arcs" in sections["plumage"]
    assert sections["distribution and habitat"].startswith("The species breeds")


def test_pick_section_prefers_exact_then_partial():
    sections = {"lead": "x", "habitat and range": "h", "diet": "d"}
    assert tx.pick_section(sections, ("diet",)) == "d"
    assert tx.pick_section(sections, ("range",)) == "h"
    assert tx.pick_section(sections, ("voice",)) is None


def test_sentences_keep_initials_and_abbreviations_together():
    out = tx.sentences("The bird (T. m. migratorius) is large. It lives near St. Louis. Done.")
    assert out == ["The bird (T. m. migratorius) is large.", "It lives near St. Louis.", "Done."]


def test_size_ranges_reads_length_and_wingspan_and_skips_wing_chord():
    desc = tx.split_sections(ROBIN)["description"]
    sizes = tx.size_ranges(desc)
    assert sizes["length_cm"] == {"min": 23.0, "max": 28.0}
    assert sizes["wingspan_cm"] == {"min": 31.0, "max": 41.0}


def test_size_ranges_units_between_and_range_beats_average():
    text = ("It has an average length of 14 cm. The total length can range from 12 to 15 cm. "
            "Typical wingspan is between 1.8 and 2.3 m.")
    sizes = tx.size_ranges(text)
    assert sizes["length_cm"] == {"min": 12.0, "max": 15.0}
    assert sizes["wingspan_cm"] == {"min": 180.0, "max": 230.0}


def test_size_ranges_ignores_tail_and_bill():
    sizes = tx.size_ranges("The tail is 23 to 37 cm long and the bill is 5 to 6 cm long.")
    assert sizes == {"length_cm": None, "wingspan_cm": None}


def test_colors_rank_plumage_and_ignore_species_names_and_eggs():
    text = ("The back is brown and the breast is brown and orange. "
            "It resembles the red-tailed hawk. The eggs are sky blue. The bill is yellow.")
    counts = tx.color_counts(text)
    assert counts["brown"] == 2 and counts["orange"] == 1
    assert "red" not in counts and "blue" not in counts
    assert counts["yellow"] == 0.5  # colour of a bare part counts half
    assert tx.colors(text)["primary"] == ["brown", "orange"]
    assert tx.colors("No colours here.") is None


def test_plumage_groups_by_first_sex_or_age_word():
    groups = tx.plumage(tx.split_sections(ROBIN)["description"])
    assert groups["adult_female"].startswith("Females tend to be duller")
    assert groups["juvenile"].startswith("Juveniles are paler")
    assert groups["adult_male"] is None
    assert "reddish-orange breast" in groups["adult"]
    assert "23 to 28 cm" not in (groups["adult"] or "")  # measurement sentences are skipped


def test_plumage_skips_sentences_that_say_nothing_about_looks():
    groups = tx.plumage("Variations include an alarm call and noises made by juveniles.")
    assert groups["juvenile"] is None


def test_sexually_dimorphic():
    assert tx.sexually_dimorphic("The sexes are similar.") is False
    assert tx.sexually_dimorphic("The species is sexually dimorphic.") is True
    assert tx.sexually_dimorphic("Males are larger than females.") is True
    assert tx.sexually_dimorphic(
        "The male is bright red with a black face. The female is buff with red wings."
    ) is True
    assert tx.sexually_dimorphic("It is a small brown bird.") is None
    assert tx.sexually_dimorphic(None) is None


def test_field_marks_both_word_orders_and_dedup_by_part():
    marks = tx.field_marks(tx.split_sections(ROBIN)["description"], limit=10)
    assert "white throat" in marks
    assert "white belly" in marks and "white undertail coverts" in marks
    assert "reddish-orange breast" in marks
    assert "white eye arcs" in marks
    assert len(tx.field_marks(tx.split_sections(ROBIN)["description"])) == 6


def test_habitat_sentences_skip_passing_mentions_of_habitat():
    text = ("Migration distance depends on their initial habitat. "
            "The breeding habitat is woodland and farmland.")
    assert tx.habitat_sentences(text) == "The breeding habitat is woodland and farmland."


def test_habitat_sentences_prefer_explicit_habitat():
    text = ("It migrates to warm areas near the coast. The breeding habitat is woodland. "
            "It is common in parks.")
    assert tx.habitat_sentences(text, n=1) == "The breeding habitat is woodland."


def test_clean_removes_empty_pronunciation_brackets():
    assert tx.clean("The robin ( ; Turdus) is a bird ( ) .") == "The robin (Turdus) is a bird."
