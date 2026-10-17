"""Parse and check LLM output (be-m3 §4.1 / §4.2). The output is only data: nothing here
touches state, and rule-external tags only ever become annotations.

parse_json_text() parses strictly, then falls back to extracting the first balanced {...}
(code fences and surrounding prose removed). validate_stage1() / validate_stage2() run the
output schema and the semantic rules and return frozen Stage1Result / Stage2Result; any
violation raises OutputInvalid(reason, detail) so that llm_client can retry or fall back.

Known limits (also in the README):
- forbidden_voice entries describe a tone ("多话", "情绪化倾诉"). Only literal occurrences of
  narrative.forbidden_phrases and of the entries themselves are caught; the tone itself cannot
  be judged by string matching.
- "Meaning preserved" for stage 2 is only checked through the crew members addressed: the
  set of crew named in the skeleton (name, short name or narrative.name_aliases, e.g. 林医生)
  must equal the set named in the text. Anything subtler needs human review or a second model.
"""
from __future__ import annotations

import functools
import json
import logging
import re
from dataclasses import dataclass, fields
from typing import Any, Mapping

import jsonschema

from ..config import Config, freeze, load_schema, thaw
from ..tags import KIND_CRITICAL, TagValidator
from .llm_config import LlmConfig

STAGE1_OUTPUT_SCHEMA = "stage1_output_schema"
STAGE2_OUTPUT_SCHEMA = "stage2_output_schema"
OUTPUT_REASONS = frozenset({
    "invalid_json", "schema", "length", "option_set", "causal_tag_mismatch", "name_changed",
    "option_leak", "unknown_speaker", "token_missing", "forbidden_voice", "truncated",
})
WARN_JSON_EXTRACTED = "json_extracted"
WARN_TOKEN_OUTSIDE_EDGE = "token_outside_edge"
FENCE = "```"
# Rule-external tags in free text. ASCII word boundaries so that a tag glued to Chinese text
# ("警报TAG_X") is still found.
TAG_PATTERN = re.compile(r"\bTAG_[A-Z0-9_]+\b", re.IGNORECASE | re.ASCII)
EXTRA_SPACES = re.compile(r"[ \t]{2,}")
# Option labels such as "A." / "B、" / "C：" at a line start (plan §4.2 rule 4).
OPTION_LABEL_PUNCT = ".、:："
DETAIL_TEXT_CHARS = 40

logger = logging.getLogger("redship_engine.narrative")


class OutputInvalid(Exception):
    """LLM output rejected. reason is one of OUTPUT_REASONS; detail is a short explanation."""

    def __init__(self, reason: str, detail: str = "") -> None:
        if reason not in OUTPUT_REASONS:
            raise ValueError(f"unknown OutputInvalid reason {reason!r}")
        self.reason = reason
        self.detail = detail
        super().__init__(f"{reason}: {detail}" if detail else reason)


# ---------------------------------------------------------------- results

def _to_json(obj) -> dict[str, Any]:
    return {f.name: thaw(getattr(obj, f.name)) for f in fields(obj)}


@dataclass(frozen=True)
class Stage1Result:
    """Validated (or fallback) stage 1 narrative. dialogue items {speaker, line};
    token_actions items {character_id, text}; tag_annotations items {raw, tag_id, kind, field}."""
    broadcast: str
    narration: str
    dialogue: tuple[Mapping[str, str], ...]
    token_actions: tuple[Mapping[str, str], ...]
    fallback: bool = False
    fallback_reason: str | None = None
    attempts: int = 0
    json_mode: bool = False
    latency_ms: int = 0
    usage: Mapping[str, Any] | None = None
    tag_annotations: tuple[Mapping[str, Any], ...] = ()
    warnings: tuple[str, ...] = ()

    def to_json(self) -> dict[str, Any]:
        return _to_json(self)


@dataclass(frozen=True)
class Stage2Result:
    """Validated (or fallback) stage 2 options, in snapshot order, disabled ones included.
    options items {option_id, skeleton_text, text, enabled}; disabled options keep skeleton_text."""
    options: tuple[Mapping[str, Any], ...]
    fallback: bool = False
    fallback_reason: str | None = None
    attempts: int = 0
    json_mode: bool = False
    latency_ms: int = 0
    usage: Mapping[str, Any] | None = None
    tag_annotations: tuple[Mapping[str, Any], ...] = ()
    warnings: tuple[str, ...] = ()

    def to_json(self) -> dict[str, Any]:
        return _to_json(self)


# ---------------------------------------------------------------- JSON parsing

def _strip_fences(text: str) -> str:
    """Content of the first ``` fenced block (language tag dropped); text unchanged if none."""
    start = text.find(FENCE)
    if start < 0:
        return text
    body = text[start + len(FENCE):]
    newline = body.find("\n")
    if newline >= 0 and body[:newline].strip().isalnum():
        body = body[newline + 1:]
    end = body.find(FENCE)
    return body if end < 0 else body[:end]


def _first_balanced_object(text: str) -> str | None:
    """First {...} whose braces balance (braces inside JSON strings ignored)."""
    start = text.find("{")
    while start >= 0:
        depth = 0
        in_string = escaped = False
        for idx in range(start, len(text)):
            ch = text[idx]
            if in_string:
                if escaped:
                    escaped = False
                elif ch == "\\":
                    escaped = True
                elif ch == '"':
                    in_string = False
            elif ch == '"':
                in_string = True
            elif ch == "{":
                depth += 1
            elif ch == "}":
                depth -= 1
                if depth == 0:
                    return text[start:idx + 1]
        start = text.find("{", start + 1)
    return None


def parse_json_text(text: str) -> tuple[Any, bool]:
    """(object, degraded). Strict json.loads first; degraded = the object had to be extracted
    from fences / surrounding prose. Raises OutputInvalid('invalid_json')."""
    if not isinstance(text, str):
        raise OutputInvalid("invalid_json", f"expected text, got {type(text).__name__}")
    try:
        return json.loads(text), False
    except ValueError:
        pass
    for candidate in (_strip_fences(text), text):
        snippet = _first_balanced_object(candidate)
        if snippet is None:
            continue
        try:
            return json.loads(snippet), True
        except ValueError:
            continue
    raise OutputInvalid("invalid_json", "no parseable JSON object in output")


# ---------------------------------------------------------------- shared checks

@functools.lru_cache(maxsize=None)
def _validator(schema_name: str) -> jsonschema.Draft202012Validator:
    return jsonschema.Draft202012Validator(load_schema(schema_name))


def _check_schema(obj: Any, schema_name: str) -> None:
    error = jsonschema.exceptions.best_match(_validator(schema_name).iter_errors(obj))
    if error is not None:
        where = ".".join(str(p) for p in error.absolute_path) or "<root>"
        raise OutputInvalid("schema", f"{where}: {error.message}"[:200])


def _check_length(text: str, max_chars: int, where: str) -> None:
    if len(text) > max_chars:
        raise OutputInvalid("length", f"{where} has {len(text)} chars > {max_chars}")


def _short(text: str) -> str:
    return text if len(text) <= DETAIL_TEXT_CHARS else text[:DETAIL_TEXT_CHARS] + "…"


class _TagScanner:
    """Finds TAG_* strings, normalizes them, records annotations and removes them from text."""

    def __init__(self, tag_validator: TagValidator, stage: str, round_no: Any) -> None:
        self._validator = tag_validator
        self._stage = stage
        self._round = round_no
        self.annotations: list[dict[str, Any]] = []

    def clean(self, text: str, where: str) -> str:
        hits = TAG_PATTERN.findall(text)
        if not hits:
            return text
        for raw in hits:
            norm = self._validator.normalize(raw)
            self.annotations.append({"raw": raw, "tag_id": norm.tag_id, "kind": norm.kind, "field": where})
            if norm.kind == KIND_CRITICAL:
                logger.warning("critical tag in llm output stage=%s round=%s raw=%s",
                               self._stage, self._round, raw)
        cleaned = EXTRA_SPACES.sub(" ", TAG_PATTERN.sub("", text)).strip()
        if not cleaned:
            raise OutputInvalid("schema", f"{where} is empty once tags are removed")
        return cleaned


def _crew_terms(cfg: Config, llm_cfg: LlmConfig) -> tuple[tuple[str, str], ...]:
    """(term, crew_id) for every name, short name and narrative.name_aliases entry."""
    aliases = llm_cfg.raw["narrative"]["name_aliases"]
    terms: dict[str, str] = {}
    for cid, char in cfg.params["characters"].items():
        for term in (char["name"], char["short"], *aliases.get(cid, ())):
            terms[term] = cid
    return tuple(sorted(terms.items(), key=lambda item: (-len(item[0]), item[0])))


def _crew_in(text: str, terms: tuple[tuple[str, str], ...]) -> set[str]:
    """Crew members addressed in text by any of their names (P5 §3.7 #5)."""
    return {cid for term, cid in terms if term in text}


# ---------------------------------------------------------------- stage 1

def _stage1_texts(obj: Mapping[str, Any]):
    """(field path, text) for every free-text field of a stage 1 object."""
    yield "broadcast", obj["broadcast"]
    yield "narration", obj["narration"]
    for i, item in enumerate(obj["dialogue"]):
        yield f"dialogue.{i}.line", item["line"]
    for i, item in enumerate(obj["token_actions"]):
        yield f"token_actions.{i}.text", item["text"]


def _option_label_pattern(snapshot: Mapping[str, Any]) -> re.Pattern | None:
    ids = [re.escape(o["option_id"]) for o in snapshot["allowed_options"]]
    if not ids:
        return None
    return re.compile(rf"(?m)^\s*(?:{'|'.join(ids)})[{re.escape(OPTION_LABEL_PUNCT)}]")


def validate_stage1(obj: Any, snapshot: Mapping[str, Any], llm_cfg: LlmConfig, cfg: Config,
                    tag_validator: TagValidator) -> Stage1Result:
    """Check a parsed stage 1 object against the snapshot (plan §4.2 rules 2-4, 6, 7).
    Returns a Stage1Result with tags removed and annotated; raises OutputInvalid."""
    snapshot = thaw(snapshot)
    _check_schema(obj, STAGE1_OUTPUT_SCHEMA)
    limits = llm_cfg.raw["limits"]
    narrative = llm_cfg.raw["narrative"]
    crew_state = snapshot["crew_state"]
    involved = tuple(crew_state)

    _check_length(obj["broadcast"], limits["broadcast_max_chars"], "broadcast")
    _check_length(obj["narration"], limits["narration_max_chars"], "narration")
    if len(obj["dialogue"]) > limits["dialogue_max_lines"]:
        raise OutputInvalid("length", f"dialogue has {len(obj['dialogue'])} lines > "
                                      f"{limits['dialogue_max_lines']}")
    for i, item in enumerate(obj["dialogue"]):
        _check_length(item["line"], limits["line_max_chars"], f"dialogue.{i}.line")
    for i, item in enumerate(obj["token_actions"]):
        _check_length(item["text"], limits["token_action_max_chars"], f"token_actions.{i}.text")

    for i, item in enumerate(obj["dialogue"]):
        if item["speaker"] not in involved:
            raise OutputInvalid("unknown_speaker", f"dialogue.{i}.speaker {item['speaker']!r} is not involved")
    for i, item in enumerate(obj["token_actions"]):
        if item["character_id"] not in involved:
            raise OutputInvalid("unknown_speaker",
                                f"token_actions.{i}.character_id {item['character_id']!r} is not involved")

    skeletons = [o["skeleton_text"] for o in snapshot["allowed_options"]]
    banned = narrative["stage1_banned_terms"]
    label = _option_label_pattern(snapshot)
    for where, text in _stage1_texts(obj):
        for skeleton in skeletons:
            if skeleton in text:
                raise OutputInvalid("option_leak", f"{where} contains option text {_short(skeleton)!r}")
        for term in banned:
            if term in text:
                raise OutputInvalid("option_leak", f"{where} contains banned term {term!r}")
        if label is not None and label.search(text):
            raise OutputInvalid("option_leak", f"{where} starts a line with an option label")

    for i, item in enumerate(obj["dialogue"]):
        speaker = item["speaker"]
        phrases = (*narrative["forbidden_phrases"][speaker], *crew_state[speaker]["forbidden_voice"])
        for phrase in phrases:
            if phrase in item["line"]:
                raise OutputInvalid("forbidden_voice", f"dialogue.{i}.line of {speaker} contains {phrase!r}")

    keywords = narrative["token_keywords"]
    directed = [d["character_id"] for d in snapshot["token_directives"]]
    for cid in directed:
        texts = [t["text"] for t in obj["token_actions"] if t["character_id"] == cid]
        if not texts:
            raise OutputInvalid("token_missing", f"no token_actions entry for {cid}")
        if not any(k in text for text in texts for k in keywords[cid]):
            raise OutputInvalid("token_missing", f"token_actions for {cid} miss the token keyword")

    warnings = []
    all_text = [text for _, text in _stage1_texts(obj)]
    for cid in involved:
        if cid in directed:
            continue
        acted = any(t["character_id"] == cid for t in obj["token_actions"])
        mentioned = any(k in text for text in all_text for k in keywords[cid])
        if acted or mentioned:
            warnings.append(f"{WARN_TOKEN_OUTSIDE_EDGE}:{cid}")

    scanner = _TagScanner(tag_validator, "stage1", snapshot.get("round"))
    return Stage1Result(
        broadcast=scanner.clean(obj["broadcast"], "broadcast"),
        narration=scanner.clean(obj["narration"], "narration"),
        dialogue=freeze([{"speaker": item["speaker"], "line": scanner.clean(item["line"], f"dialogue.{i}.line")}
                         for i, item in enumerate(obj["dialogue"])]),
        token_actions=freeze([{"character_id": item["character_id"],
                               "text": scanner.clean(item["text"], f"token_actions.{i}.text")}
                              for i, item in enumerate(obj["token_actions"])]),
        tag_annotations=freeze(scanner.annotations),
        warnings=tuple(warnings),
    )


# ---------------------------------------------------------------- stage 2

def validate_stage2(obj: Any, snapshot: Mapping[str, Any], llm_cfg: LlmConfig, cfg: Config,
                    tag_validator: TagValidator) -> Stage2Result:
    """Check a parsed stage 2 object (plan §4.2 rules 2, 3, 5, 6). Returns all snapshot options
    in snapshot order (enabled ones polished, disabled ones as skeleton); raises OutputInvalid."""
    snapshot = thaw(snapshot)
    _check_schema(obj, STAGE2_OUTPUT_SCHEMA)
    max_chars = llm_cfg.raw["limits"]["option_text_max_chars"]
    allowed = snapshot["allowed_options"]
    enabled = {o["option_id"]: o for o in allowed if o["enabled"]}

    ids = [o["option_id"] for o in obj["options"]]
    duplicates = sorted({i for i in ids if ids.count(i) > 1})
    if duplicates:
        raise OutputInvalid("option_set", f"duplicate option_id {duplicates}")
    if set(ids) != set(enabled):
        extra = sorted(set(ids) - set(enabled))
        missing = sorted(set(enabled) - set(ids))
        raise OutputInvalid("option_set", f"extra {extra}, missing {missing}")

    for option in obj["options"]:
        if option["causal_tag"] != enabled[option["option_id"]]["causal_tag"]:
            raise OutputInvalid("causal_tag_mismatch", f"option {option['option_id']} causal_tag changed")
    for option in obj["options"]:
        _check_length(option["text"], max_chars, f"option {option['option_id']}")

    terms = _crew_terms(cfg, llm_cfg)
    for option in obj["options"]:
        skeleton = enabled[option["option_id"]]["skeleton_text"]
        in_skeleton = _crew_in(skeleton, terms)
        in_text = _crew_in(option["text"], terms)
        if in_skeleton - in_text:
            raise OutputInvalid("name_changed",
                                f"option {option['option_id']} dropped {sorted(in_skeleton - in_text)}")
        if in_text - in_skeleton:
            raise OutputInvalid("name_changed",
                                f"option {option['option_id']} added {sorted(in_text - in_skeleton)}")

    scanner = _TagScanner(tag_validator, "stage2", snapshot.get("round"))
    polished = {o["option_id"]: scanner.clean(o["text"], f"option {o['option_id']}") for o in obj["options"]}
    return Stage2Result(options=stage2_options(allowed, polished),
                        tag_annotations=freeze(scanner.annotations))


def stage2_options(allowed_options, polished: Mapping[str, str]) -> tuple[Mapping[str, Any], ...]:
    """Frozen result options in snapshot order; options without a polished text keep skeleton_text."""
    return freeze([
        {"option_id": o["option_id"], "skeleton_text": o["skeleton_text"],
         "text": polished.get(o["option_id"], o["skeleton_text"]) if o["enabled"] else o["skeleton_text"],
         "enabled": o["enabled"]}
        for o in allowed_options
    ])
