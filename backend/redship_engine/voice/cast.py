"""Load voice_cast.yaml and resolve presets by character_id."""
from __future__ import annotations

from pathlib import Path
from typing import Any, Mapping

from ..config import DATA_DIR, load_yaml

VOICE_CAST_PATH = DATA_DIR / "voice_cast.yaml"

# Kept in sync with voice_cast.yaml examples (fallback if yaml missing keys).
EXAMPLE_LINES: dict[str, str] = {
    "zhou_shenxing": "液压泄漏。先断那个阀。",
    "lin_zhiwan": "先坐一下。我看看你的手。",
    "su_yan": "偏航零点三，修正窗口还有四分钟。",
    "a_li": "中庭还活着。别说放弃那两个字。",
    "chen_mo": "够七天。第八天不行。",
    "lu_ye": "确认。闸已锁死。",
}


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
    data = cast if cast is not None else load_voice_cast()
    examples = data.get("examples") or {}
    if character_id in examples:
        return str(examples[character_id])
    if character_id in EXAMPLE_LINES:
        return EXAMPLE_LINES[character_id]
    raise KeyError(f"no example line for {character_id!r}")
