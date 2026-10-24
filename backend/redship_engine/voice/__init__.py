"""Crew voice cast MVP: one TTS engine, presets keyed by character_id."""
from .cast import EXAMPLE_LINES, VOICE_CAST_PATH, list_cast, load_voice_cast, resolve_preset
from .tts import synthesize, speak

__all__ = [
    "EXAMPLE_LINES",
    "VOICE_CAST_PATH",
    "list_cast",
    "load_voice_cast",
    "resolve_preset",
    "synthesize",
    "speak",
]
