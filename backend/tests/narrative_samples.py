"""Shared snapshots and well-formed LLM outputs for test_validation / test_llm_client."""
from __future__ import annotations

import copy
import tempfile
from pathlib import Path

import yaml

from redship_engine import rule_engine
from redship_engine.narrative import llm_config
from redship_engine.narrative.snapshot_builder import build_snapshot
from redship_engine.state_store import StateStore
from tests.conftest import deep_merge, season_off_config

ROUNDS = 200


def event_snapshots(rounds: int = ROUNDS):
    """(cfg, llm_cfg, [snapshot of every event round in the first `rounds` rounds]).
    Season units are off so the sampled everyday events do not move when a unit is added."""
    cfg = season_off_config(Path(tempfile.mkdtemp(prefix="season_off_")))
    llm_cfg = llm_config.load_llm_config(None, cfg)
    engine = rule_engine.build_engine(cfg, StateStore.from_config(cfg))
    snaps = []
    for _ in range(rounds):
        preview = engine.preview()
        if preview.event is not None:
            snaps.append(build_snapshot(preview, cfg, llm_cfg))
        engine.tick()
    return cfg, llm_cfg, snaps


def token_snapshot(snaps):
    """First snapshot with a token directive and at least one involved crew member without one."""
    for snap in snaps:
        directed = {d["character_id"] for d in snap["token_directives"]}
        if directed and set(snap["crew_state"]) - directed:
            return snap
    raise AssertionError("no token snapshot found")


def write_llm(tmp_path, cfg, overrides, name="llm.yaml"):
    """LlmConfig from a deep-merged copy of the default llm.yaml."""
    base = yaml.safe_load(llm_config.DEFAULT_LLM_CONFIG.read_text(encoding="utf-8"))
    path = tmp_path / name
    path.write_text(yaml.safe_dump(deep_merge(base, overrides), allow_unicode=True, sort_keys=False),
                    encoding="utf-8")
    return llm_config.load_llm_config(path, cfg)


def good_stage1(snap, llm_cfg):
    """A stage 1 object that passes validation for snap."""
    keywords = llm_cfg.raw["narrative"]["token_keywords"]
    speaker = snap["event"]["actors"][0]
    return {
        "broadcast": f"【薪·日志】第{snap['round']}回合，{snap['event']['location_label']}。",
        "narration": f"{snap['event']['location_label']}的照明降了一档，循环泵还在低鸣。",
        "dialogue": [{"speaker": speaker, "line": "读数在涨。"}],
        "token_actions": [
            {"character_id": d["character_id"], "text": f"手指停在{keywords[d['character_id']][0]}上。"}
            for d in snap["token_directives"]
        ],
    }


def good_stage2(snap):
    """A stage 2 object that passes validation for snap (each skeleton + '。')."""
    return {"options": [{"option_id": o["option_id"], "causal_tag": o["causal_tag"],
                         "text": o["skeleton_text"] + "。"}
                        for o in snap["allowed_options"] if o["enabled"]]}


def clone(obj):
    return copy.deepcopy(obj)
