"""Load voice_cast.yaml and resolve presets by character_id."""
from __future__ import annotations

from pathlib import Path
from typing import Any, Mapping

from ..config import DATA_DIR, load_yaml

VOICE_CAST_PATH = DATA_DIR / "voice_cast.yaml"


def load_voice_cast(path: Path | None = None) -> Mapping[str, Any]:
    data = load_yaml(path or VOICE_CAST_PATH)
    if not isinstance(data, dict):
        raise ValueError("voice_cast.yaml must be a mapping")
    presets = data.get("presets")
    if not isinstance(presets, dict) or not presets:
        raise ValueError("voice_cast.yaml missing presets")
    return data


def resolve_preset(character_id: str, cast: Mapping[str, Any] | None = None) -> dict[str, Any]:
    data = cast if cast is not None else load_voice_cast()
    presets = data["presets"]
    if character_id not in presets:
        known = ", ".join(sorted(presets))
        raise KeyError(f"no voice preset for character_id={character_id!r}; known: {known}")
    p = dict(presets[character_id])
    p["character_id"] = character_id
    p.setdefault("rate", "+0%")
    p.setdefault("pitch", "+0Hz")
    p.setdefault("volume", "+0%")
    if "voice" not in p:
        raise ValueError(f"preset {character_id} missing voice")
    return p


def list_cast(cast: Mapping[str, Any] | None = None) -> list[str]:
    data = cast if cast is not None else load_voice_cast()
    return list(data["presets"].keys())


def example_line(character_id: str, cast: Mapping[str, Any] | None = None) -> str:
    """Doc example line for a character; the single source is voice_cast.yaml `examples`."""
    data = cast if cast is not None else load_voice_cast()
    examples = data.get("examples") or {}
    if character_id in examples:
        return str(examples[character_id])
    raise KeyError(f"no example line for {character_id!r}")
