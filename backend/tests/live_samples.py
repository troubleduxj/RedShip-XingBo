"""Shared builders for the live session tests (FakeClock, mock provider)."""
from __future__ import annotations

from redship_engine import export, rule_engine
from redship_engine.config import load_config
from redship_engine.live import serve_config
from redship_engine.live.clock import FakeClock
from redship_engine.live.session import LiveSession
from redship_engine.narrative import llm_config, providers
from redship_engine.narrative.llm_client import NarrativeClient
from redship_engine.narrative.snapshot_builder import state_hash
from redship_engine.state_store import StateStore
from tests.narrative_samples import write_llm

FAST_LLM = {"backoff": {"base_seconds": 0.001, "max_seconds": 0.002}}


class HashingEngine:
    """Engine wrapper that records the state hash after every tick and the tick arguments."""

    def __init__(self, engine):
        self.engine = engine
        self.hashes = []
        self.calls = []

    def preview(self):
        return self.engine.preview()

    def view(self):
        return self.engine.view()

    def tick(self, **kwargs):
        self.calls.append(kwargs)
        record = self.engine.tick(**kwargs)
        self.hashes.append(state_hash(self.engine.view()))
        return record


def make_session(tmp_path, *, auto=True, serve=None, llm=None, seed=None, danmaku=None, watch_only=False):
    """(session, clock, engine wrapper, cfg, out dir)."""
    cfg = load_config(milestone=2, seed=seed)
    llm_cfg = write_llm(tmp_path, cfg, {**FAST_LLM, **(llm or {})}, name="llm_live.yaml")
    scfg = serve_config.load_serve_config(None, cfg, environ={}, overrides=serve)
    engine = HashingEngine(rule_engine.build_engine(cfg, StateStore.from_config(cfg)))
    client = NarrativeClient(providers.build_provider(llm_cfg, cfg, seed=cfg.seed), llm_cfg, cfg)
    clock = FakeClock(auto=auto)
    out = tmp_path / "out"
    return LiveSession(engine, cfg, llm_cfg, client, scfg, clock, out, danmaku=danmaku,
                       watch_only=watch_only), clock, engine, cfg, out


def plain_hashes(rounds: int, seed=None):
    """State hashes of a plain fast-forward run, plus its simulation outputs as text."""
    cfg = load_config(milestone=2, seed=seed)
    engine = rule_engine.build_engine(cfg, StateStore.from_config(cfg))
    hashes = []
    for _ in range(rounds):
        engine.tick()
        hashes.append(state_hash(engine.view()))
    return hashes


def write_fast_forward(out_dir, rounds: int):
    cfg = load_config(milestone=2)
    engine = rule_engine.build_engine(cfg, StateStore.from_config(cfg))
    out_dir.mkdir(parents=True, exist_ok=True)
    exp = cfg.params["export"]
    with export.CsvWriter(out_dir / exp["csv_filename"], cfg.params["crew_order"]) as csv_out, \
            export.JsonlWriter(out_dir / exp["jsonl_filename"]) as jsonl_out:
        for _ in range(rounds):
            record = engine.tick()
            csv_out.write_row(export.csv_row(record, engine.view(), cfg))
            jsonl_out.write(record)
    return out_dir


def first_vote_round(limit: int = 200) -> int:
    """First round of the default run whose preview has an event."""
    cfg = load_config(milestone=2)
    engine = rule_engine.build_engine(cfg, StateStore.from_config(cfg))
    for _ in range(limit):
        preview = engine.preview()
        if preview.event is not None:
            return preview.round
        engine.tick()
    raise AssertionError("no event round")


def drain(sub):
    out = []
    while not sub.empty():
        out.append(sub.get_nowait())
    return out


async def drive(clock, predicate, step=0.5, limit=20000):
    """Advance the manual FakeClock in `step` increments until predicate() is true."""
    for _ in range(limit):
        if predicate():
            return
        await clock.advance(step)
    raise AssertionError("condition not reached")
