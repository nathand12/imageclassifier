"""Everything that builds and measures the model; none of it is needed to classify photos.

    fetch, prepare, check     download iNaturalist photos and crop them to the bird
    test_sets, quality        build the field-like test set (field_test / field_hard)
    train, finetune, augment  linear probe and end-to-end fine-tuning
    bakeoff                   compare backbones with frozen-feature probes
    evaluate                  accuracy and calibration on val / field_test / field_hard / CUB
    wise, leakage             WiSE-FT weight blending; pretraining-overlap check
    detcheck, nobird_train    detector check set; the trained not-a-bird check

Inputs and results live in `training/` at the project root (see training/README.md). The
finished model is written to `models/`, where classification picks it up.
"""
