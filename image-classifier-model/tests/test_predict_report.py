import json
from datetime import datetime
from pathlib import Path

from PIL import Image

from birdclf import paths
from birdclf.review import predict_report as pr

CFG = {
    "predict": {"low_conf": 0.5, "tta": True, "max_birds": 5, "report_image_size": 200},
    "detection": {"crop": {"pad": 0.2}},
}


def test_run_dir_name_has_time_count_and_source():
    when = datetime(2026, 11, 3, 1, 32, 10)
    assert (
        pr.run_dir_name(when, 20, Path("/mnt/photos/Test For Classify"))
        == "2026-11-03_013210_predict_20-images_Test-For-Classify"
    )
    assert pr.run_dir_name(when, 1, Path("samples")).endswith("_predict_1-image_samples")


def test_slug_is_folder_safe():
    assert pr.slug("Trip: Occoquan / day 2!") == "Trip-Occoquan-day-2"
    assert pr.slug("///") == "photos"


def test_make_run_dir_never_reuses_a_folder(tmp_path):
    when = datetime(2026, 1, 1)
    a = pr.make_run_dir(when, 3, Path("x"), root=tmp_path)
    b = pr.make_run_dir(when, 3, Path("x"), root=tmp_path)
    assert a != b and (a / "images").is_dir() and (b / "images").is_dir()


def _bird(box, found, top, conf=0.8):
    return {"box": box, "det_conf": conf, "found": found, "top": top}


def test_report_writes_html_json_and_images(tmp_path, monkeypatch):
    monkeypatch.setattr(paths, "RUNS", tmp_path / "runs")
    img = Image.new("RGB", (800, 600), "gray")
    rep = pr.PredictReport(CFG, Path("samples"), 2, "test-model", lambda s: s.replace("_", " "))

    two_birds = [
        _bird((100, 100, 300, 250), True, [("Anas_platyrhynchos", 0.92), ("Anas_rubripes", 0.05)]),
        _bird((500, 300, 560, 360), True, [("Ardea_herodias", 0.31), ("Ardea_alba", 0.30)], 0.2),
    ]
    rep.add(Path("one.jpg"), img, two_birds)
    rep.add(Path("two.jpg"), img, [_bird((0, 0, 800, 600), False, [("Columba_livia", 0.4)], 0.0)])
    report = rep.write("one.jpg\n")

    out = report.parent
    assert out.parent == tmp_path / "runs"
    assert "_predict_2-images_samples" in out.name
    data = json.loads((out / "results.json").read_text(encoding="utf-8"))
    assert [it["status"] for it in data["items"]] == ["review", "nobird"]
    assert data["summary"] == {
        "images": 2,
        "birds": 2,
        "confident": 1,
        "review": 1,
        "no_bird": 1,
        "not_bird_boxes": 0,
        "species": [{"name": "Anas platyrhynchos", "count": 1, "best": 0.92}],
    }
    first = data["items"][0]
    assert (out / first["image"]).is_file()
    assert all((out / b["crop"]).is_file() for b in first["birds"])
    assert data["items"][1]["birds"][0]["crop"] is None  # no bird -> no crop
    with Image.open(out / first["image"]) as preview:
        assert max(preview.size) == 200  # downscaled copy, not the original
    html = report.read_text(encoding="utf-8")
    assert "__DATA__" not in html and "Anas platyrhynchos" in html
    assert (out / "results.txt").read_text(encoding="utf-8") == "one.jpg\n"


def test_annotate_draws_boxes_only_for_found_birds():
    img = Image.new("RGB", (400, 400), "white")
    boxed = pr.annotate(img, [_bird((50, 50, 150, 150), True, [])], 400)
    plain = pr.annotate(img, [_bird((50, 50, 150, 150), False, [])], 400)
    assert boxed.getpixel((100, 150)) != (255, 255, 255)  # bottom edge of the box
    assert plain.getpixel((100, 150)) == (255, 255, 255)


def test_photo_links_map_container_paths_to_the_host():
    from birdclf.review.pages import photo_link

    cfg = {"report": {"path_map": {"/mnt/photos": "C:/Users/me/Desktop/Test For Classify"}}}
    link = photo_link("/mnt/photos/sub/DSCF0001.JPG", cfg)
    assert link == "file:///C:/Users/me/Desktop/Test%20For%20Classify/sub/DSCF0001.JPG"
    assert photo_link("/mnt/photosX/a.jpg", cfg) == "file:///mnt/photosX/a.jpg"  # whole segments
    assert photo_link("/data/a.jpg", {}) == "file:///data/a.jpg"


def test_run_copy_of_a_page_points_at_the_shared_thumbnails(tmp_path, monkeypatch):
    from birdclf import runs
    from birdclf.review.pages import write_page

    run = tmp_path / "runs" / "r1"
    run.mkdir(parents=True)
    monkeypatch.setattr(runs, "_current", run)
    write_page('<img src="thumbs/a.jpg">{"t": "thumbs/b.jpg"}', tmp_path / "report.html")
    assert (tmp_path / "report.html").read_text() == '<img src="thumbs/a.jpg">{"t": "thumbs/b.jpg"}'
    copy = (run / "report.html").read_text()
    assert copy == '<img src="../../thumbs/a.jpg">{"t": "../../thumbs/b.jpg"}'


def test_spread_picks_evenly_through_the_folder():
    from birdclf.predict import spread

    assert spread(list(range(10)), 5) == [0, 2, 4, 6, 8]
    assert spread(list(range(3)), 5) == [0, 1, 2] and spread(list(range(3)), None) == [0, 1, 2]


def test_box_labels_stay_inside_the_photo():
    from PIL import Image

    from birdclf.review.predict_report import annotate

    img = Image.new("RGB", (400, 300), "white")
    birds = [
        {"found": True, "box": (330, 5, 395, 60)},  # top-right corner: a long label must not spill
        {"found": True, "box": (320, 10, 390, 70)},
    ]
    out = annotate(img, birds, 400, ["Northern Rough-winged Swallow 98%", "Tree Swallow 51% ?"])
    assert out.size == (400, 300)
    px = out.load()
    assert px[399, 2] != (255, 255, 255) or px[399, 30] != (255, 255, 255)  # label reached the edge
