"""The segmenter's loading and inference code, run on the CPU with randomly
initialised weights of the real architecture: needs no Model/best.pt, so it
runs in CI too. (What the trained weights detect is the evaluation's job:
eval/evaluate.py.)"""

from collections.abc import Iterator
from pathlib import Path

import numpy as np
import pytest
import segmentation_models_pytorch as smp
import torch

from app.config import settings
from app.services import detector, segmenter
from app.services.errors import ModelUnavailable
from tests.test_contract import assert_valid


@pytest.fixture(scope="module")
def random_weights(tmp_path_factory: pytest.TempPathFactory) -> Path:
    torch.manual_seed(0)
    net = segmenter.Norm(smp.Unet("mit_b3", encoder_weights=None, classes=len(segmenter.CLASSES)))
    path = tmp_path_factory.mktemp("weights") / "random.pt"
    torch.save(net.state_dict(), path)
    return path


@pytest.fixture
def loaded(monkeypatch: pytest.MonkeyPatch, random_weights: Path) -> Iterator[segmenter.Segmenter]:
    monkeypatch.setattr(settings, "model_path", random_weights)
    monkeypatch.setattr(settings, "model_device", "cpu")
    segmenter.load()
    try:
        yield segmenter.get()
    finally:
        segmenter._segmenter = None


@pytest.fixture(autouse=True)
def forget_the_model() -> Iterator[None]:
    yield
    segmenter._segmenter = None


def test_loads_on_the_cpu_and_describes_itself(loaded):
    assert segmenter.status() == (True, "cpu", None)
    gpu, model = segmenter.describe()
    assert gpu is None  # no GPU details on the CPU
    assert model is not None and model["file"] == "random.pt" and model["method"] == "unet-mitb3"
    assert len(model["sha256"]) == 12


def test_predicts_one_class_id_per_pixel_at_the_requested_size(loaded):
    plan = np.full((300, 200, 3), 255, np.uint8)
    plan[100:110, 20:180] = 0
    mask = loaded.predict(plan, (150, 100))
    assert mask.shape == (150, 100) and mask.dtype == np.uint8
    assert mask.max() < len(segmenter.CLASSES)


def test_the_unet_detector_output_matches_the_contract(loaded, monkeypatch):
    monkeypatch.setattr(settings, "max_vectorize_side", 128)  # keep it quick: the mask is 128 px
    plan = np.full((256, 192, 3), 255, np.uint8)
    result, metadata = detector._detect_unet(plan)
    assert metadata.method == "unet-mitb3" and (metadata.imageWidth, metadata.imageHeight) == (192, 256)
    assert "cpu" in (metadata.notes or "")
    assert_valid(result.model_dump())


def test_bad_weights_are_reported_without_paths(monkeypatch, tmp_path):
    broken = tmp_path / "broken.pt"
    broken.write_bytes(b"not a checkpoint")
    monkeypatch.setattr(settings, "model_path", broken)
    monkeypatch.setattr(settings, "model_device", "cpu")
    segmenter.load()
    ready, _, error = segmenter.status()
    assert not ready
    assert error is not None and error.startswith("Model failed to load (") and str(tmp_path) not in error
    with pytest.raises(ModelUnavailable):
        segmenter.get()
    assert segmenter.describe() == (None, None)


def test_asking_for_a_gpu_that_is_not_there_says_so(monkeypatch, random_weights):
    monkeypatch.setattr(settings, "model_path", random_weights)
    monkeypatch.setattr(settings, "model_device", "cuda")
    monkeypatch.setattr(torch.cuda, "is_available", lambda: False)
    segmenter.load()
    assert segmenter.status() == (False, None, "MODEL_DEVICE=cuda, but PyTorch cannot see an NVIDIA GPU")


def test_auto_picks_the_cpu_without_a_gpu(monkeypatch):
    monkeypatch.setattr(settings, "model_device", "auto")
    monkeypatch.setattr(torch.cuda, "is_available", lambda: False)
    assert segmenter._pick_device().type == "cpu"
