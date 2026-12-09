"""Train the not-a-bird check (`birdclf detcheck nobird`) on the labelled detcheck boxes.

The check itself (`birdclf.nobird`) is part of classification; this module only fits its
head (`models/nobird_head.pt`) and reports how the `is_not_bird` rule trades birds lost
against non-birds removed, with photo-grouped cross-validation.
"""

import json

import numpy as np
import torch

from birdclf import nobird, paths
from birdclf.nobird import SCALE

FOLDS = 5


def fit_head(X: torch.Tensor, y: torch.Tensor, weight_decay: float = 1e-2):
    """Class-balanced L2 logistic regression (LBFGS) -> (w, b)."""
    w = torch.zeros(X.shape[1], requires_grad=True)
    b = torch.zeros(1, requires_grad=True)
    opt = torch.optim.LBFGS([w, b], max_iter=300, line_search_fn="strong_wolfe")
    pos = y.mean()
    weight = torch.where(y > 0, 0.5 / pos, 0.5 / (1 - pos))

    def closure():
        opt.zero_grad()
        z = X @ w * SCALE + b
        loss = torch.nn.functional.binary_cross_entropy_with_logits(z, y, reduction="none")
        loss = (loss * weight).mean() + weight_decay * (w**2).sum()
        loss.backward()
        return loss

    opt.step(closure)
    return w.detach(), b.detach()


def auc(pos, neg) -> float:
    pos, neg = torch.as_tensor(pos)[:, None], torch.as_tensor(neg)[None, :]
    return float(((pos > neg).float() + 0.5 * (pos == neg).float()).mean())


def train(cfg: dict) -> dict:
    """Train the check on the labelled detcheck boxes and report cross-validated results."""
    from birdclf import imaging, verify
    from birdclf.predict import Predictor
    from birdclf.training import detcheck

    labels = detcheck.read_labels()
    data = json.loads(detcheck.CANDIDATES.read_text(encoding="utf-8"))
    verifier = verify.get_verifier(cfg["detection"]["crop"].get("verifier", "dfn2b"))
    predictor = Predictor(cfg)
    feats, rows = [], []
    for ph in data["photos"]:
        cands = [c for c in ph["cands"] if labels.get(c["id"]) in ("b", "n")]
        if not cands:
            continue
        img = imaging.load_image(ph["path"])
        boxes = [tuple(c["box"]) for c in cands]
        feats.append(verifier.embed(img, boxes))
        for c, box in zip(cands, boxes, strict=True):
            conf = float(predictor.classify_crops(predictor._tta_crops(img, box)).mean(0).max())
            rows.append({"photo": ph["idx"], "id": c["id"], "bird": labels[c["id"]] == "b"})
            rows[-1]["species_conf"] = conf
    X = torch.cat(feats)
    y = torch.tensor([r["bird"] for r in rows], dtype=torch.float32)

    photos = np.array([r["photo"] for r in rows])
    fold = {p: k % FOLDS for k, p in enumerate(np.unique(photos))}
    f = np.array([fold[p] for p in photos])
    oof = torch.zeros(len(y))
    for k in range(FOLDS):  # every box scored by a head that never saw its photo
        tr, te = torch.from_numpy(f != k), torch.from_numpy(f == k)
        w, b = fit_head(X[tr], y[tr])
        oof[te] = torch.sigmoid(X[te] @ w * SCALE + b)
    for r, s in zip(rows, oof.tolist(), strict=True):
        r["bird_prob"] = s

    w, b = fit_head(X, y)
    head_path = nobird.HEAD  # looked up now, so tests can redirect it
    head_path.parent.mkdir(parents=True, exist_ok=True)
    torch.save(
        {"w": w, "b": b, "scale": SCALE, "verifier": verifier.which, "n_boxes": len(y)}, head_path
    )
    birds, others = oof[y > 0], oof[y == 0]
    report = {
        "boxes": len(rows),
        "birds": int(y.sum()),
        "auc_cross_validated": auc(birds, others),
        "rows": rows,
    }
    out = paths.DETCHECK / "nobird.json"
    out.write_text(json.dumps(report, indent=1), encoding="utf-8")
    print(
        f"trained on {len(rows)} labelled boxes ({int(y.sum())} birds); "
        f"cross-validated AUC {report['auc_cross_validated']:.3f}; saved {head_path}"
    )
    print_tradeoffs(rows, cfg["predict"]["low_conf"])
    return report


def print_tradeoffs(rows: list[dict], low_conf: float) -> None:
    """Birds lost and non-birds removed by `is_not_bird` and by a few simple cut-offs."""
    birds = [r for r in rows if r["bird"]]
    others = [r for r in rows if not r["bird"]]

    def count(rule):
        lost = sum(rule(r) for r in birds)
        gone = sum(rule(r) for r in others)
        return f"birds lost {lost}/{len(birds)}, non-birds removed {gone}/{len(others)}"

    for t in (0.05, 0.1, 0.2, 0.3):
        rule = lambda r, t=t: r["species_conf"] < low_conf and r["bird_prob"] < t  # noqa: E731
        print(f"  review boxes with bird_prob < {t:.2f}: {count(rule)}")
    try:
        mine = lambda r: nobird.is_not_bird(r["species_conf"], r["bird_prob"], low_conf)  # noqa: E731
        print(f"  is_not_bird (in use): {count(mine)}")
    except NotImplementedError:
        print("  is_not_bird is not written yet")
