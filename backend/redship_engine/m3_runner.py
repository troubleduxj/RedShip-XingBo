"""M3 run mode (be-m3 §7, D1 / D7): the only module that holds both the RuleEngine and the
NarrativeClient.

Per round: preview -> (event) snapshot + state hash -> narrate -> state hash -> tick() ->
compare preview with the record -> write CSV / simulation JSONL / console exactly like
--fast-forward, plus the narrative JSONL line and the Markdown script section.
Nothing produced by the LLM is ever passed to the engine: tick() takes no arguments and the
runner only calls engine.preview(), engine.tick() and engine.view().
"""
from __future__ import annotations

import logging
import sys
from pathlib import Path
from typing import Any

from . import export
from .config import Config, freeze
from .narrative.llm_client import NarrativeClient
from .narrative.llm_config import LlmConfig
from .narrative.narrative_export import (
    WARN_PREVIEW_MISMATCH, MarkdownScriptWriter, NarrativeJsonlWriter, narrative_entry)
from .narrative.secrets import redact
from .narrative.snapshot_builder import build_snapshot, state_hash, truncate_excerpt
from .state_store import TickRolledBack

EXIT_OK = 0
EXIT_ROLLED_BACK = 2
OPTION_FIELDS = ("option_id", "causal_tag", "skeleton_text", "enabled", "requires_reason")

logger = logging.getLogger("redship_engine.narrative")


def _preview_options(preview) -> list[tuple]:
    return [tuple(getattr(o, f) for f in OPTION_FIELDS) for o in preview.options]


def _record_options(record) -> list[tuple]:
    return [tuple(o[f] for f in OPTION_FIELDS) for o in record.event["options"]]


def preview_matches(preview, record) -> bool:
    """Same event and the same options (id, tag, text, availability) in preview and tick."""
    if preview.event is None or record.event is None:
        return preview.event is None and record.event is None
    return (preview.event.event_id == record.event["event_id"]
            and _preview_options(preview) == _record_options(record))


async def run(engine, cfg: Config, llm_cfg: LlmConfig, client: NarrativeClient, rounds: int,
              out_dir: str | Path, csv_out: export.CsvWriter, jsonl_out: export.JsonlWriter) -> int:
    """Run `rounds` M3 rounds. Returns EXIT_OK, or EXIT_ROLLED_BACK after writing the
    rollback line (same handling as --fast-forward). Closes the provider at the end."""
    out_dir = Path(out_dir)
    output = llm_cfg.raw["output"]
    excerpt_chars = llm_cfg.raw["snapshot"]["last_narrative_excerpt_max_chars"]
    header = {"provider": llm_cfg.provider, "model": llm_cfg.model, "seed": cfg.seed, "rounds": rounds}
    last_excerpt: str | None = None
    try:
        with NarrativeJsonlWriter(out_dir / output["narrative_jsonl"]) as narrative_out, \
                MarkdownScriptWriter(out_dir / output["script_md"], header) as script_out:
            for _ in range(rounds):
                preview = engine.preview()
                narrated: dict[str, Any] | None = None
                if preview.event is not None:
                    snapshot = build_snapshot(preview, cfg, llm_cfg, last_excerpt)
                    before = state_hash(engine.view())
                    result = await client.narrate(freeze(snapshot))
                    after = state_hash(engine.view())
                    narrated = {"snapshot": snapshot, "result": result, "before": before, "after": after}

                try:
                    record = engine.tick()
                except TickRolledBack as exc:
                    jsonl_out.write_rollback(exc.round, exc.cause)
                    print(redact(f"rolled back: {exc}"), file=sys.stderr)
                    return EXIT_ROLLED_BACK
                csv_out.write_row(export.csv_row(record, engine.view(), cfg))
                jsonl_out.write(record)
                print(export.console_line(record, cfg), flush=True)

                warnings = [] if preview_matches(preview, record) else [WARN_PREVIEW_MISMATCH]
                if warnings:
                    logger.warning("preview_mismatch round=%s", record.round)
                if narrated is None:
                    script_out.quiet(record.round)
                    continue
                chosen = record.event["chosen_option"] if record.event is not None else None
                result = narrated["result"]
                narrative_out.write(narrative_entry(
                    snapshot=narrated["snapshot"], result=result, cfg=cfg,
                    provider=llm_cfg.provider, model=llm_cfg.model,
                    state_hash_before=narrated["before"], state_hash_after=narrated["after"],
                    chosen_option=chosen, warnings=warnings))
                script_out.event(narrated["snapshot"], result, chosen)
                if not result.stage1.fallback:
                    last_excerpt = truncate_excerpt(result.stage1.narration, excerpt_chars)
        return EXIT_OK
    finally:
        await client.provider.aclose()
