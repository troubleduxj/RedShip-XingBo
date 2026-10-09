"""Narrative outputs of the M3 run (be-m3 §7): narrative_log.jsonl and narrative_script.md.

Both writers only receive plain data (snapshot dict, NarrativeResult, option ids, hashes);
they never see the engine. Every string written to the JSONL line goes through
secrets.redact, so error / reason fields can never carry a key. The script header names
provider, model, seed and round count only.
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Mapping, Sequence

from ..config import Config, thaw
from .llm_client import NarrativeResult
from .secrets import redact
from .snapshot_builder import SnapshotInvalid, snapshot_hash, validate_snapshot

WARN_PREVIEW_MISMATCH = "preview_mismatch"
SCRIPT_TITLE = "# 《红船·星泊》叙事剧本"
RANGE_DASH = "–"
STAGE_LABELS = (("stage1", "阶段1"), ("stage2", "阶段2"))


def _dumps(obj) -> str:
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"))


def _redact_all(obj: Any) -> Any:
    """JSON-ready copy with every string redacted."""
    if isinstance(obj, str):
        return redact(obj)
    if isinstance(obj, Mapping):
        return {k: _redact_all(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [_redact_all(v) for v in obj]
    return obj


def chosen_text(result: NarrativeResult, option_id: str | None) -> str | None:
    """Polished text of the chosen option (skeleton_text when stage 2 fell back)."""
    for option in result.stage2.options:
        if option["option_id"] == option_id:
            return option["text"]
    return None


def snapshot_summary(snapshot: Mapping[str, Any], cfg: Config) -> dict[str, Any]:
    try:
        validate_snapshot(snapshot, cfg)
        required_ok = True
    except SnapshotInvalid:
        required_ok = False
    return {
        "actors": list(snapshot["event"]["actors"]),
        "involved": list(snapshot["crew_state"]),
        "token_directives": [d["character_id"] for d in snapshot["token_directives"]],
        "enabled_options": [o["option_id"] for o in snapshot["allowed_options"] if o["enabled"]],
        "required_fields_ok": required_ok,
    }


def narrative_entry(*, snapshot: Mapping[str, Any], result: NarrativeResult, cfg: Config,
                    provider: str, model: str, state_hash_before: str, state_hash_after: str,
                    chosen_option: str | None, warnings: Sequence[str] = ()) -> dict[str, Any]:
    """One narrative_log.jsonl line (field order of plan §7)."""
    snap = thaw(snapshot)
    return {
        "round": snap["round"],
        "event_id": snap["event"]["event_id"],
        "title": snap["event"]["title"],
        "snapshot_sha256": snapshot_hash(snap),
        "snapshot_summary": snapshot_summary(snap, cfg),
        "state_hash_before": state_hash_before,
        "state_hash_after": state_hash_after,
        "provider": provider,
        "model": model,
        "stage1": result.stage1.to_json(),
        "stage2": result.stage2.to_json(),
        "chosen_option": chosen_option,
        "chosen_text": chosen_text(result, chosen_option),
        "total_latency_ms": result.latency_ms,
        "warnings": list(warnings),
    }


class NarrativeJsonlWriter:
    """narrative_log.jsonl: one compact UTF-8 JSON line per event round, strings redacted."""

    def __init__(self, path: str | Path) -> None:
        self._fh = open(path, "w", encoding="utf-8", newline="\n")

    def write(self, entry: Mapping[str, Any]) -> None:
        self._fh.write(_dumps(_redact_all(thaw(entry))) + "\n")
        self._fh.flush()

    def close(self) -> None:
        self._fh.close()

    def __enter__(self) -> "NarrativeJsonlWriter":
        return self

    def __exit__(self, *exc) -> None:
        self.close()


class MarkdownScriptWriter:
    """narrative_script.md: one section per event round; runs of quiet rounds collapse into
    one line '*第 a–b 回合：船上无事。*'. header: provider / model / seed / rounds (no key)."""

    def __init__(self, path: str | Path, header: Mapping[str, Any]) -> None:
        self._fh = open(path, "w", encoding="utf-8", newline="\n")
        self._quiet: tuple[int, int] | None = None
        lines = [SCRIPT_TITLE, ""]
        lines += [f"- {key}：{value}" for key, value in header.items()]
        self._emit(lines)

    def _emit(self, lines: Sequence[str]) -> None:
        self._fh.write("\n".join(lines) + "\n")
        self._fh.flush()

    def quiet(self, round_no: int) -> None:
        if self._quiet is not None and self._quiet[1] + 1 == round_no:
            self._quiet = (self._quiet[0], round_no)
            return
        self._flush_quiet()
        self._quiet = (round_no, round_no)

    def _flush_quiet(self) -> None:
        if self._quiet is None:
            return
        first, last = self._quiet
        span = f"{first}" if first == last else f"{first}{RANGE_DASH}{last}"
        self._emit(["", f"*第 {span} 回合：船上无事。*"])
        self._quiet = None

    def event(self, snapshot: Mapping[str, Any], result: NarrativeResult,
              chosen_option: str | None) -> None:
        self._flush_quiet()
        snap = thaw(snapshot)
        event = snap["event"]
        crew = snap["crew_state"]

        def short(cid: str) -> str:
            return crew[cid]["short"] if cid in crew else cid

        s1, s2 = result.stage1, result.stage2
        lines = ["", f"## 第 {snap['round']} 回合 · {event['title']}（{event['location_label']}）", "",
                 f"> {s1.broadcast}", "", s1.narration]
        if s1.dialogue or s1.token_actions:
            lines.append("")
        lines += [f"**{short(d['speaker'])}**：{d['line']}" for d in s1.dialogue]
        lines += [f"*{t['text']}*" for t in s1.token_actions]

        reasons = {o["option_id"]: o.get("requires_reason") for o in snap["allowed_options"]}
        lines += ["", "选项："]
        for o in s2.options:
            if o["enabled"]:
                lines.append(f"- {o['option_id']}. {o['text']}（原：{o['skeleton_text']}）")
            else:
                lines.append(f"- {o['option_id']}. ~~{o['skeleton_text']}~~"
                             f"（未解锁：{reasons.get(o['option_id']) or ''}）")
        lines += ["", f"船长的选择：{chosen_option}. {chosen_text(result, chosen_option) or ''}"]
        notes = [f"（{label} 兜底：{redact(str(stage.fallback_reason))}）"
                 for key, label in STAGE_LABELS
                 for stage in (getattr(result, key),) if stage.fallback]
        if notes:
            lines += ["", *notes]
        self._emit(lines)

    def close(self) -> None:
        self._flush_quiet()
        self._fh.close()

    def __enter__(self) -> "MarkdownScriptWriter":
        return self

    def __exit__(self, *exc) -> None:
        self.close()
