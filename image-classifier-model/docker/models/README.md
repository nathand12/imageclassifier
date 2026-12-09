# Staged model weights

`bash docker/stage.sh` copies the weights the model service needs into this folder
(~3 GB, not committed). `Dockerfile.service` bakes them into the image.
Without them, build anyway and run with `BIRDCLF_FAKE=1`.
