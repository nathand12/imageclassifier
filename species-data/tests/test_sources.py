from species_info.build import plausible_length, size_class
from species_info.names import label_to_scientific, norm_common, norm_scientific
from species_info.sources import bulk, web


def test_names():
    assert label_to_scientific("Turdus_migratorius") == "Turdus migratorius"
    assert norm_common("Black-capped Chickadee") == norm_common("black capped chickadee")
    assert norm_common("Grey Catbird") == norm_common("Gray Catbird")
    assert norm_common("Cooper's Hawk") == "coopers hawk"
    assert norm_scientific("turdus  MIGRATORIUS") == "Turdus migratorius"


def test_num_treats_missing_codes_as_none():
    assert bulk._num("NA") is None
    assert bulk._num("-999") is None
    assert bulk._num(-999) is None
    assert bulk._num("3.5") == 3.5
    assert bulk._num(None) is None


def test_index_falls_back_to_common_name():
    idx = bulk._Index()
    idx.add("Larus smithsonianus", "American Herring Gull", {"id": 1})
    assert idx.lookup(["Larus argentatus", "Larus smithsonianus"]) == {"id": 1}
    assert idx.lookup(["Nope nope"], "american herring gull") == {"id": 1}
    assert idx.lookup(["Nope nope"]) is None


def test_bbs_trend_label_uses_credible_interval():
    def row(trend, low, high):
        return {"Trend": trend, "2.5%CI": low, "97.5%CI": high, "N Routes": "10",
                "Years": "1966-2023", "Region Name": "Survey-wide (core)"}

    assert bulk.BreedingBirdSurvey.fields(row("1.2", "0.4", "2.0"))["label"] == "increasing"
    assert bulk.BreedingBirdSurvey.fields(row("-1.2", "-2.0", "-0.1"))["label"] == "decreasing"
    assert bulk.BreedingBirdSurvey.fields(row("0.07", "-0.02", "0.15"))["label"] == "stable"


def test_size_class():
    assert size_class(None) is None
    assert size_class(11.9) == "very small"
    assert size_class(42.6) == "small"
    assert size_class(78.5) == "medium"
    assert size_class(843) == "large"
    assert size_class(4700) == "very large"


def test_wikipedia_title_from_url():
    assert web.wikipedia_title_from_url("http://en.wikipedia.org/wiki/American_robin") == (
        "American_robin"
    )
    assert web.wikipedia_title_from_url("https://en.wikipedia.org/wiki/Cooper%27s_hawk") == (
        "Cooper's_hawk"
    )
    assert web.wikipedia_title_from_url(None) is None


def test_plausible_length_rejects_lengths_too_short_for_mass():
    assert plausible_length({"min": 23, "max": 28}, 78.5)  # robin
    assert plausible_length({"min": 38, "max": 38}, 39.3)  # scissor-tailed flycatcher
    assert not plausible_length({"min": 17.5, "max": 20.4}, 341.9)  # teal: a misparse
    assert plausible_length(None, 100) and plausible_length({"min": 5, "max": 6}, None)


def test_photo_is_open_needs_open_license_and_credit():
    def photo(license, credit="Jane Doe"):
        return {"url": "https://example.org/a.jpg", "license": license, "credit": credit}

    assert web.photo_is_open(photo("cc-by"))
    assert web.photo_is_open(photo("CC BY-SA 4.0"))
    assert web.photo_is_open(photo("cc0", credit=None))
    assert web.photo_is_open(photo("Public domain", credit=None))
    assert not web.photo_is_open(photo("cc-by", credit="  "))
    assert not web.photo_is_open(photo("cc-by-nc"))
    assert not web.photo_is_open(photo(None))
    assert not web.photo_is_open({"license": "cc0", "credit": "x", "url": None})
    assert not web.photo_is_open(None)


def test_inat_photo_uses_medium_size():
    p = web.inat_photo({"id": 7, "url": "https://x.org/photos/7/square.jpg",
                        "license_code": "cc-by", "attribution": "(c) A"})
    assert p == {"url": "https://x.org/photos/7/medium.jpg",
                 "page": "https://www.inaturalist.org/photos/7",
                 "license": "cc-by", "credit": "(c) A", "source": "iNaturalist"}
    assert web.inat_photo(None) is None
