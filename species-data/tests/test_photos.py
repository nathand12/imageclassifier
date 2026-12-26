from species_info import photos


def result(boxes, labels, conf=0.9, size=(1000, 800)):
    return {
        "image": {"width": size[0], "height": size[1]},
        "birds": [
            {"box": dict(zip(("x1", "y1", "x2", "y2"), box, strict=True)), "detector_confidence": 0.9,
             "top": [{"label": label, "confidence": conf}]}
            for box, label in zip(boxes, labels, strict=True)
        ],
    }


def test_clear_large_bird_of_the_right_species_scores_its_confidence():
    s = photos.score_result(result([(200, 150, 700, 650)], ["Botaurus_lentiginosus"]),
                            "Botaurus_lentiginosus")
    assert s["score"] == 0.9


def test_wrong_species_or_no_bird_scores_zero():
    assert photos.score_result(result([(200, 150, 700, 650)], ["Spiza_americana"]),
                               "Botaurus_lentiginosus")["score"] == 0
    assert photos.score_result({"image": {"width": 10, "height": 10}, "birds": []},
                               "Botaurus_lentiginosus")["score"] == 0


def test_small_cut_off_or_crowded_birds_score_lower():
    label = "Turdus_migratorius"
    big = photos.score_result(result([(200, 150, 700, 650)], [label]), label)["score"]
    tiny = photos.score_result(result([(500, 400, 560, 450)], [label]), label)["score"]
    cut = photos.score_result(result([(0, 0, 1000, 500)], [label]), label)["score"]
    crowd = photos.score_result(result([(200, 150, 700, 650), (10, 10, 60, 60)],
                                       [label, label]), label)["score"]
    assert tiny < 0.1 < big
    assert cut < big and crowd < big


def test_choose_ranks_drops_unclear_and_limits_each_photographer():
    def p(url, who):
        return {"url": url, "credit": f"(c) {who}, some rights reserved (CC BY)"}

    scored = [(p("a", "Ann"), {"score": 0.7}), (p("b", "Ann"), {"score": 0.95}),
              (p("c", "Ann"), {"score": 0.9}), (p("d", "Bo"), {"score": 0.1}),
              (p("e", "Cy"), {"score": 0.5})]
    assert [x["url"] for x in photos.choose(scored)] == ["b", "c", "e"]


def test_thumb_url():
    assert photos.thumb_url({"source": "iNaturalist",
                             "url": "https://x/photos/1/medium.jpg"}) == "https://x/photos/1/small.jpg"
    commons = "https://upload.wikimedia.org/wikipedia/commons/thumb/6/61/A.JPG/500px-A.JPG"
    assert photos.thumb_url({"source": "Wikimedia Commons", "url": commons}).endswith("/250px-A.JPG")


def test_dead_juvenile_and_feather_observations_are_unwanted():
    def obs(*pairs):
        return {"annotations": [{"controlled_attribute_id": t, "controlled_value_id": v}
                                for t, v in pairs]}

    assert photos._unwanted(obs((17, 19)))
    assert photos._unwanted(obs((1, 8)))
    assert photos._unwanted(obs((22, 23)))
    assert not photos._unwanted(obs((17, 18), (1, 2), (22, 24)))
    assert not photos._unwanted({})


def test_most_visible_falls_back_to_the_clearest_bird():
    scored = [({"url": "a"}, {"score": 0, "visible": 0.2}), ({"url": "b"}, {"score": 0, "visible": 0.7}),
              ({"url": "c"}, {"score": 0, "reason": "no bird detected"})]
    assert photos.most_visible(scored) == [{"url": "b"}]
    assert photos.most_visible([]) == []


def test_choose_puts_the_clearest_male_first():
    def p(url, sex=None):
        return {"url": url, "sex": sex, "credit": f"(c) {url}, some rights reserved (CC BY)"}

    scored = [(p("f", "female"), {"score": 0.95}), (p("m1", "male"), {"score": 0.6}),
              (p("u"), {"score": 0.9}), (p("m2", "male"), {"score": 0.7}),
              (p("x", "male"), {"score": 0.1})]
    assert [p["url"] for p in photos.choose(scored)] == ["m2", "f", "u", "m1"]


def test_sex_comes_from_the_observation_annotation():
    assert photos._sex({"annotations": [{"controlled_attribute_id": 9,
                                         "controlled_value_id": 11}]}) == "male"
    assert photos._sex({"annotations": [{"controlled_attribute_id": 9,
                                         "controlled_value_id": 10}]}) == "female"
    assert photos._sex({}) is None
