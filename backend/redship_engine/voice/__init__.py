"""Crew voice cast MVP: one TTS engine, presets keyed by character_id."""
from .cast import VOICE_CAST_PATH, example_line, list_cast, load_voice_cast, resolve_preset
from .tts import synthesize, speak

__all__ = [
    "VOICE_CAST_PATH",
    "example_line",
    "list_cast",
    "load_voice_cast",
    "resolve_preset",
    "synthesize",
    "speak",
]
