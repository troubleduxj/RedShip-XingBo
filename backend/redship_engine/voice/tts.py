"""edge-tts synthesis + optional local playback, keyed by character_id preset."""
from __future__ import annotations

import asyncio
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from typing import Any

from .cast import load_voice_cast, resolve_preset


async def _save_mp3(text: str, preset: MappingLike, out: Path) -> None:
    import edge_tts

    communicate = edge_tts.Communicate(
        text,
        preset["voice"],
        rate=preset["rate"],
        pitch=preset["pitch"],
        volume=preset["volume"],
    )
    await communicate.save(str(out))


# typing alias without importing Mapping at runtime cost
MappingLike = dict[str, Any]


def synthesize(
    character_id: str,
    text: str,
    *,
    out: Path | None = None,
    cast: dict[str, Any] | None = None,
) -> Path:
    """Resolve preset by character_id and write an mp3. Returns output path."""
    data = cast if cast is not None else dict(load_voice_cast())
    preset = resolve_preset(character_id, data)
    if out is None:
        safe = character_id.replace("/", "_")
        out = Path(tempfile.gettempdir()) / f"redship-voice-{safe}.mp3"
    out = Path(out)
    out.parent.mkdir(parents=True, exist_ok=True)
    asyncio.run(_save_mp3(text, preset, out))
    return out


def _play_windows(path: Path) -> None:
    """Play mp3 via WPF MediaPlayer (no extra pip deps). Blocks until done."""
    ps = f"""
Add-Type -AssemblyName PresentationCore
$p = New-Object System.Windows.Media.MediaPlayer
$u = [Uri]::new((Resolve-Path -LiteralPath '{str(path).replace(chr(39), chr(39)+chr(39))}').Path)
$p.Open($u)
$p.Volume = 1.0
$p.Play()
while ($p.Position -eq [TimeSpan]::Zero -and $p.NaturalDuration.HasTimeSpan -eq $false) {{
  Start-Sleep -Milliseconds 50
}}
while ($p.NaturalDuration.HasTimeSpan -eq $false) {{ Start-Sleep -Milliseconds 50 }}
$end = $p.NaturalDuration.TimeSpan
while ($p.Position -lt $end) {{ Start-Sleep -Milliseconds 100 }}
$p.Close()
"""
    subprocess.run(
        ["powershell", "-NoProfile", "-Command", ps],
        check=False,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )


def _play(path: Path) -> None:
    if sys.platform.startswith("win"):
        _play_windows(path)
        return
    # Best-effort fallbacks
    for cmd in (("ffplay", "-nodisp", "-autoexit", "-loglevel", "quiet", str(path)),
                ("afplay", str(path))):
        try:
            subprocess.run(cmd, check=False)
            return
        except FileNotFoundError:
            continue
    # Last resort: open with OS handler (may not block)
    if hasattr(os, "startfile"):
        os.startfile(path)  # type: ignore[attr-defined]
        time.sleep(2)


def speak(
    character_id: str,
    text: str,
    *,
    out: Path | None = None,
    play: bool = True,
    cast: dict[str, Any] | None = None,
) -> Path:
    """播报链路：按 character_id 取预设 → 合成 → 可选播放。"""
    path = synthesize(character_id, text, out=out, cast=cast)
    if play:
        _play(path)
    return path
