"""Shared fixtures (plan D11). Parameter changes in tests always go through
write_params / write_init_state, never through switches in the engine code."""
from __future__ import annotations

import copy
from pathlib import Path

import pytest
import yaml

from redship_engine import config as config_mod

BACKEND_DIR = Path(__file__).resolve().parents[1]

# Override value that removes the key instead of replacing it.
DELETE = "__DELETE__"


def deep_merge(base: dict, overrides: dict) -> dict:
    out = copy.deepcopy(base)
    for key, value in overrides.items():
        if value == DELETE:
            out.pop(key, None)
        elif isinstance(value, dict) and isinstance(out.get(key), dict):
            out[key] = deep_merge(out[key], value)
        else:
            out[key] = copy.deepcopy(value)
    return out


def _write_merged(source: Path, tmp_path: Path, name: str, overrides: dict) -> Path:
    base = yaml.safe_load(source.read_text(encoding="utf-8"))
    path = Path(tmp_path) / name
    path.write_text(yaml.safe_dump(deep_merge(base, overrides), allow_unicode=True, sort_keys=False),
                    encoding="utf-8")
    return path


@pytest.fixture
def write_params():
    """write_params(tmp_path, overrides) -> Path of a deep-merged copy of params.yaml."""
    def _write(tmp_path: Path, overrides: dict) -> Path:
        return _write_merged(config_mod.DEFAULT_PARAMS, tmp_path, "params.yaml", overrides)
    return _write


@pytest.fixture
def write_init_state():
    """write_init_state(tmp_path, overrides) -> Path of a deep-merged copy of init_state.yaml."""
    def _write(tmp_path: Path, overrides: dict) -> Path:
        return _write_merged(config_mod.DEFAULT_INIT_STATE, tmp_path, "init_state.yaml", overrides)
    return _write


@pytest.fixture
def cfg_m1():
    return config_mod.load_config(milestone=1)


@pytest.fixture
def cfg_m2():
    return config_mod.load_config(milestone=2)
