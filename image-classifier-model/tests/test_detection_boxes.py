import threading

import numpy as np
from PIL import Image

from birdclf import detection, gpu
from birdclf.detection import (
    crop_bird,
    crop_box,
    detect_birds,
    full_box,
    merge_boxes,
    square_box,
    tile_grid,
)


def test_square_box_is_square_and_padded():
    x1, y1, x2, y2 = square_box((400, 300, 500, 340), (1000, 800), 0.2)
    assert x2 - x1 == y2 - y1 == 140  # longer side 100 * (1 + 2 * 0.2)
    assert (x1 + x2) / 2 == 450 and (y1 + y2) / 2 == 320


def test_square_box_shifts_inside_frame_at_edges():
    assert square_box((0, 0, 100, 50), (1000, 800), 0.2) == (0, 0, 140, 140)
    x1, y1, x2, y2 = square_box((950, 750, 1000, 800), (1000, 800), 0.5)
    assert (x2, y2) == (1000, 800) and x2 - x1 == y2 - y1 == 100


def test_square_box_shrinks_to_shorter_image_side():
    assert square_box((0, 0, 900, 700), (1000, 400), 0.5) == (250, 0, 650, 400)
    x1, y1, x2, y2 = square_box((100, 100, 900, 300), (1000, 400), 0.2)
    assert (y1, y2) == (0, 400) and 0 <= x1 and x2 <= 1000 and x2 - x1 == 400


def test_full_box_and_crop_box_fallback_is_centered_square():
    img = Image.new("RGB", (200, 100))
    assert full_box(img) == (0, 0, 200, 100)
    assert square_box(full_box(img), img.size, 0.0) == (50, 0, 150, 100)
    assert crop_box(img, full_box(img), 0.0, 64).size == (64, 64)


def test_crop_box_picks_the_right_pixels():
    img = Image.new("RGB", (100, 100), (0, 0, 0))
    img.paste((255, 0, 0), (40, 40, 60, 60))
    crop = crop_box(img, (40, 40, 60, 60), 0.0, 20)
    assert crop.size == (20, 20) and (np.asarray(crop) == (255, 0, 0)).all()


def test_tile_grid_covers_the_image_with_overlap():
    w, h = 1000, 600
    tiles = tile_grid((w, h), 0.2)
    assert len(tiles) == 4
    covered = np.zeros((h, w), bool)
    for x1, y1, x2, y2 in tiles:
        assert 0 <= x1 < x2 <= w and 0 <= y1 < y2 <= h
        covered[y1:y2, x1:x2] = True
    assert covered.all()
    assert tiles[0][2] > tiles[1][0]  # neighbouring tiles overlap


def test_merge_boxes_suppresses_overlaps_and_keeps_best():
    dets = [
        ((0, 0, 100, 100), 0.5),
        ((5, 5, 105, 105), 0.9),
        ((300, 300, 340, 340), 0.3),
    ]
    merged = merge_boxes(dets, iou=0.5)
    assert [c for _, c in merged] == [0.9, 0.3]
    assert merge_boxes([]) == []


class _Arr(np.ndarray):
    """ndarray with the torch-style `.cpu().numpy()` chain the detector code calls."""

    def cpu(self):
        return self

    def numpy(self):
        return np.asarray(self)


class _Boxes:
    def __init__(self, xyxy, conf):
        self.xyxy = np.array(xyxy, float).reshape(-1, 4).view(_Arr)
        self.conf = np.array(conf, float).view(_Arr)

    def __len__(self):
        return len(self.conf)


class _Result:
    def __init__(self, xyxy, conf):
        self.boxes = _Boxes(xyxy, conf)


class FakeDetector:
    """Returns canned boxes per call, in order; records the size of each image it sees."""

    def __init__(self, *outputs):
        self.outputs, self.sizes = list(outputs), []

    def __call__(self, img, **_):
        self.sizes.append((img.shape[1], img.shape[0]))  # a (height, width, BGR) array
        xyxy, conf = self.outputs.pop(0) if self.outputs else ([], [])
        return [_Result(xyxy, conf)]


def _use(monkeypatch, detector):
    monkeypatch.setattr(detection, "get_detector", lambda name=None: detector)
    return detector


def test_detector_gets_bgr_pixels_and_holds_the_gpu_lock(monkeypatch):
    seen = {}

    def detector(img, **_):
        def try_lock():
            seen["free"] = gpu.LOCK.acquire(blocking=False)

        other = threading.Thread(target=try_lock)
        other.start()
        other.join()
        seen["pixel"] = img[0, 0].tolist()
        return [_Result([], [])]

    _use(monkeypatch, detector)
    detect_birds(Image.new("RGB", (40, 30), (1, 2, 3)), tile=False)
    assert seen == {"free": False, "pixel": [3, 2, 1]}


def test_bgr_copy_has_every_row():
    rows = detection.STRIP * 2 + 5  # the last strip is a short one
    rgb = np.random.default_rng(0).integers(0, 256, (rows, 7, 3), np.uint8)
    assert np.array_equal(detection._bgr(Image.fromarray(rgb)), rgb[:, :, ::-1])


def test_detect_birds_sorts_by_conf_times_area(monkeypatch):
    _use(monkeypatch, FakeDetector(([(0, 0, 10, 10), (100, 100, 300, 300)], [0.9, 0.5])))
    dets = detect_birds(Image.new("RGB", (400, 400)))
    assert [d[0] for d in dets] == [(100, 100, 300, 300), (0, 0, 10, 10)]


def test_detect_birds_tiles_only_when_full_frame_is_empty(monkeypatch):
    img = Image.new("RGB", (1000, 800))
    det = _use(monkeypatch, FakeDetector(([(1, 1, 5, 5)], [0.4])))
    assert len(detect_birds(img)) == 1 and len(det.sizes) == 1  # no tiles needed

    det = _use(monkeypatch, FakeDetector(([], [])))
    assert detect_birds(img, tile=False) == [] and len(det.sizes) == 1


def test_detect_birds_maps_tile_boxes_back_and_merges(monkeypatch):
    img = Image.new("RGB", (1000, 800))
    tiles = tile_grid(img.size, 0.2)
    ox, oy = tiles[3][0], tiles[3][1]
    bird = (ox + 10, oy + 20, ox + 50, oy + 60)  # in image coordinates
    # full frame and tiles 0-2 find nothing; the last (bottom-right) tile finds the bird
    det = _use(
        monkeypatch,
        FakeDetector(
            ([], []),
            ([], []),
            ([], []),
            ([], []),
            ([(10, 20, 50, 60)], [0.8]),
        ),
    )
    dets = detect_birds(img, **{"imgsz": 640, "conf": 0.1, "pad": 0.2, "out_size": 336})
    assert len(det.sizes) == 5
    assert dets == [(bird, 0.8)]


def test_crop_bird_found_and_fallback(monkeypatch):
    img = Image.new("RGB", (300, 200), (10, 10, 10))
    img.paste((255, 255, 255), (100, 50, 140, 90))
    _use(monkeypatch, FakeDetector(([(100, 50, 140, 90)], [0.9])))
    crop, found = crop_bird(img, pad=0.0, out_size=40)
    assert found and crop.size == (40, 40) and (np.asarray(crop) == 255).all()

    _use(monkeypatch, FakeDetector())
    crop, found = crop_bird(img, out_size=50)
    assert not found and crop.size == (50, 50)


def test_drop_nested_removes_boxes_inside_a_kept_box():
    from birdclf.detection import drop_nested

    big = ((100, 100, 300, 300), 0.6)
    inside = ((120, 110, 250, 200), 0.9)  # same bird, tighter box
    other = ((400, 100, 500, 200), 0.5)  # a second bird
    touching = ((280, 100, 380, 200), 0.5)  # overlaps `big` by 20% of its area: kept
    assert drop_nested([big, inside, other, touching]) == [big, other, touching]
    assert drop_nested([inside, big]) == [inside]  # the first box always survives
    assert drop_nested([]) == []


def test_select_birds_default_matches_old_behaviour_and_new_options():
    from birdclf.detection import select_birds

    big_weak = ((0, 0, 400, 300), 0.3)  # e.g. a branch: large box, low confidence
    small_sure = ((500, 500, 560, 540), 0.9)  # the real bird
    speck = ((700, 700, 705, 705), 0.2)
    full = [small_sure, big_weak, speck]
    assert select_birds(full, [])[0] == big_weak  # prominence = confidence x area
    assert select_birds(full, [], rank="confidence")[0] == small_sure
    assert select_birds(full, [], rank="confidence", extra_conf=0.5) == [small_sure]
    assert select_birds(full, [], conf=0.25) == [big_weak, small_sure]  # speck below conf
    # tile boxes are only used when the full frame has nothing above conf
    tiles = [((10, 10, 20, 20), 0.8)]
    assert select_birds([speck], tiles, conf=0.25) == tiles
    assert select_birds([speck], tiles, conf=0.25, tile=False) == []


def test_drop_nested_union_grows_the_kept_box_to_the_whole_bird():
    from birdclf.detection import drop_nested

    head = ((60, 0, 100, 40), 0.9)  # confident box on part of the bird
    whole = ((0, 0, 100, 60), 0.4)  # looser box around the whole bird
    other = ((300, 300, 340, 340), 0.8)
    assert drop_nested([head, whole, other], 0.5) == [head, other]
    assert drop_nested([head, whole, other], 0.5, union=True) == [((0, 0, 100, 60), 0.9), other]


def test_select_birds_birdness_check():
    from birdclf.detection import select_birds

    bird, stick, bird2 = ((0, 0, 50, 50), 0.6), ((100, 0, 300, 20), 0.9), ((400, 0, 450, 50), 0.5)
    birdness = {bird[0]: 0.9, stick[0]: 0.05, bird2[0]: 0.8}
    check = lambda boxes: [birdness[tuple(b)] for b in boxes]  # noqa: E731
    full = [bird, stick, bird2]
    kw = {"rank": "confidence", "birdness": check}
    assert select_birds(full, [], **kw) == [stick, bird, bird2]  # no check without min_birdness
    assert select_birds(full, [], min_birdness=0.3, **kw) == [bird, bird2]
    # "extras": the first box is kept whatever its birdness
    assert select_birds(full, [], min_birdness=0.3, verify_scope="extras", **kw) == [
        stick,
        bird,
        bird2,
    ][:1] + [bird, bird2]
    # "verified" ranks by confidence x birdness
    assert select_birds(full, [], rank="verified", birdness=check)[0] == bird


def test_verifier_letterbox_is_square_and_keeps_only_the_box():
    from birdclf.verify import letterbox

    img = Image.new("RGB", (400, 300), "red")
    out = letterbox(img, (10, 10, 110, 40))
    assert out.size[0] == out.size[1] == 120  # 100 px wide + 10% margin each side
    assert out.getpixel((60, 2)) == (124, 124, 124)  # grey above the short crop
