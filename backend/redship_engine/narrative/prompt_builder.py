"""Render chat messages from the Chinese templates in prompts/ (be-m3 §4, D8).

Templates are data: this module only assembles them with string.Template. Snapshot data is
embedded as JSON (ensure_ascii=False, indent=1), separate from the instructions.
Stage 1 never sees allowed_options (no option can leak into the narrative); stage 2 sees only
the event title / location, the actors' names and the enabled options. Tag effects
(tag_catalog) never reach a prompt; causal_tag is passed to stage 2 as an opaque id.
"""
from __future__ import annotations

import json
import re
from pathlib import Path
from string import Template
from types import MappingProxyType
from typing import Any, Mapping

from ..config import PACKAGE_DIR, Config, ConfigError, thaw
from ..tags import CAPTAIN
from .llm_config import LlmConfig

PROMPTS_DIR = PACKAGE_DIR / "prompts"
SYSTEM_TEMPLATE = "system.md"
CHARACTER_TEMPLATE = "character.md"
STAGE1_TEMPLATE = "stage1.md"
STAGE2_TEMPLATE = "stage2.md"
ROLE_SYSTEM = "system"
ROLE_USER = "user"
YES = "是"
NO = "否"
LIST_SEPARATOR = "、"
NONE_TEXT = "无"
PAIR_SEPARATOR = "->"
DECIMALS = 1
# Tag ids are removed from the previous-round context before it reaches stage 1 (D8).
TAG_IN_TEXT = re.compile(r"\bTAG_[A-Z0-9_]+\b", re.IGNORECASE | re.ASCII)

# Placeholders each template may use; anything else is a configuration error.
TEMPLATE_FIELDS = MappingProxyType({
    SYSTEM_TEMPLATE: frozenset(),
    CHARACTER_TEMPLATE: frozenset({
        "short", "role", "character_id", "name", "character_brief", "speech_style", "core_belief",
        "forbidden_voice", "stress_band", "current_stress", "latent_tension", "affinity_lines",
        "captain_affinity", "active_memory_tags", "token_anchor", "token_required"}),
    STAGE1_TEMPLATE: frozenset({
        "speaker_ids", "broadcast_max_chars", "narration_max_chars", "dialogue_max_lines",
        "line_max_chars", "token_action_max_chars", "banned_terms", "narrative_anchor", "event_json",
        "characters", "affinity_preview_json", "active_memories_json", "emotional_underlay_json",
        "previous_round_context_json", "token_directives_json"}),
    STAGE2_TEMPLATE: frozenset({
        "option_text_max_chars", "title", "location_label", "actor_names", "options_json"}),
})


def _dump(obj: Any) -> str:
    return json.dumps(obj, ensure_ascii=False, indent=1)


def _number(value: float) -> str:
    return f"{value:.{DECIMALS}f}"


class PromptBuilder:
    """Loads the templates once per instance and renders stage 1 / stage 2 messages.
    Raises ConfigError (naming the template file) for unreadable templates or bad placeholders."""

    def __init__(self, llm_cfg: LlmConfig, cfg: Config, prompts_dir: str | Path = PROMPTS_DIR) -> None:
        self._llm = llm_cfg.raw
        self._characters = cfg.params["characters"]
        self._dir = Path(prompts_dir)
        self._templates = {name: self._load(name, fields) for name, fields in TEMPLATE_FIELDS.items()}

    def _load(self, name: str, allowed: frozenset) -> Template:
        path = self._dir / name
        try:
            template = Template(path.read_text(encoding="utf-8"))
        except OSError as exc:
            raise ConfigError(f"cannot read prompt template: {exc}", file=path) from exc
        if not template.is_valid():
            raise ConfigError("invalid $ placeholder syntax (write $$ for a literal $)", file=path)
        unknown = sorted(set(template.get_identifiers()) - allowed)
        if unknown:
            raise ConfigError(f"unknown placeholder ${{{unknown[0]}}}", file=path, key_path=(unknown[0],))
        return template

    def _render(self, name: str, values: Mapping[str, Any]) -> str:
        try:
            return self._templates[name].substitute(values)
        except KeyError as exc:
            raise ConfigError(f"no value for placeholder ${{{exc.args[0]}}}", file=self._dir / name,
                              key_path=(exc.args[0],)) from exc

    # ------------------------------------------------ stage 1

    def _character(self, block: Mapping[str, Any], snapshot: Mapping[str, Any]) -> str:
        cid = block["character_id"]
        pairs = snapshot["affinity_preview"]
        lines = []
        for dst, value in block["affinity_to_target"].items():
            if dst == CAPTAIN:
                continue
            pair = pairs.get(f"{cid}{PAIR_SEPARATOR}{dst}")
            label = f"（{pair['mood_label']}）" if pair else ""
            lines.append(f"{self._characters[dst]['short']} {_number(value)}{label}")
        captain = block["affinity_to_target"].get(CAPTAIN)
        return self._render(CHARACTER_TEMPLATE, {
            "short": block.get("short", cid),
            "role": block.get("role", ""),
            "character_id": cid,
            "name": block.get("name", cid),
            "character_brief": block["character_brief"],
            "speech_style": block["speech_style"],
            "core_belief": block["core_belief"],
            "forbidden_voice": LIST_SEPARATOR.join(block["forbidden_voice"]),
            "stress_band": block.get("stress_band", ""),
            "current_stress": _number(block["current_stress"]),
            "latent_tension": _number(block["latent_tension"]),
            "affinity_lines": "；".join(lines) or NONE_TEXT,
            "captain_affinity": _number(captain) if captain is not None else NONE_TEXT,
            "active_memory_tags": LIST_SEPARATOR.join(block["active_memory_tags"]) or NONE_TEXT,
            "token_anchor": block["token_anchor"],
            "token_required": YES if block.get("token_required") else NO,
        })

    def stage1_messages(self, snapshot: Mapping[str, Any]) -> list[dict[str, str]]:
        """[system, user] for stage 1. Contains no allowed_options."""
        snap = thaw(snapshot)
        limits = self._llm["limits"]
        context = dict(snap["previous_round_context"])
        if isinstance(context.get("last_decision"), str):
            context["last_decision"] = TAG_IN_TEXT.sub("", context["last_decision"]).strip(" :：")
        user = self._render(STAGE1_TEMPLATE, {
            "speaker_ids": LIST_SEPARATOR.join(snap["crew_state"]),
            "broadcast_max_chars": limits["broadcast_max_chars"],
            "narration_max_chars": limits["narration_max_chars"],
            "dialogue_max_lines": limits["dialogue_max_lines"],
            "line_max_chars": limits["line_max_chars"],
            "token_action_max_chars": limits["token_action_max_chars"],
            "banned_terms": LIST_SEPARATOR.join(self._llm["narrative"]["stage1_banned_terms"]),
            "narrative_anchor": snap["narrative_anchor"],
            "event_json": _dump(snap["event"]),
            "characters": "\n".join(self._character(block, snap) for block in snap["crew_state"].values()),
            "affinity_preview_json": _dump(snap["affinity_preview"]),
            "active_memories_json": _dump(snap["active_memories"]),
            "emotional_underlay_json": _dump(snap["emotional_underlay"]),
            "previous_round_context_json": _dump(context),
            "token_directives_json": _dump(snap["token_directives"]),
        })
        return [{"role": ROLE_SYSTEM, "content": self._render(SYSTEM_TEMPLATE, {})},
                {"role": ROLE_USER, "content": user}]

    # ------------------------------------------------ stage 2

    def stage2_messages(self, snapshot: Mapping[str, Any]) -> list[dict[str, str]]:
        """[system, user] for stage 2: event title / location, actor names, enabled options."""
        snap = thaw(snapshot)
        event = snap["event"]
        options = [{"option_id": o["option_id"], "skeleton_text": o["skeleton_text"],
                    "causal_tag": o["causal_tag"]}
                   for o in snap["allowed_options"] if o["enabled"]]
        names = [self._characters[cid]["short"] for cid in event["actors"] if cid in self._characters]
        user = self._render(STAGE2_TEMPLATE, {
            "option_text_max_chars": self._llm["limits"]["option_text_max_chars"],
            "title": event["title"],
            "location_label": event["location_label"],
            "actor_names": LIST_SEPARATOR.join(names) or NONE_TEXT,
            "options_json": _dump(options),
        })
        return [{"role": ROLE_SYSTEM, "content": self._render(SYSTEM_TEMPLATE, {})},
                {"role": ROLE_USER, "content": user}]
