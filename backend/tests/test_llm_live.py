"""Live smoke test against the real providers (be-m3 §8). Skipped unless run with
`pytest -m live`; each test is skipped when its key variable is unset.

Each provider gets exactly one minimal request: stage 2 only, two options, retries 0,
max_tokens 32 / 64, budget 20 s. The key value is never printed; only provider, model,
latency, usage and the fallback reason are."""
import asyncio
import os

import pytest
import yaml

from redship_engine import rule_engine
from redship_engine.config import freeze, load_config
from redship_engine.narrative import llm_config, providers
from redship_engine.narrative.llm_client import NarrativeClient
from redship_engine.narrative.snapshot_builder import build_snapshot, validate_snapshot
from redship_engine.narrative.validation import Stage2Result
from redship_engine.state_store import StateStore
from tests.conftest import deep_merge

BUDGET_SECONDS = 20
LIVE_OVERRIDES = {
    "retries": 0,
    "stream": False,
    "max_tokens": {"stage1": 32, "stage2": 64},
    "timeout_seconds": BUDGET_SECONDS,
    "budget": {"stage1_seconds": BUDGET_SECONDS, "stage2_seconds": BUDGET_SECONDS},
}
OPTIONS = 2


def _small_snapshot(cfg, llm_cfg):
    """First event round of the default run, cut down to its first two enabled options."""
    engine = rule_engine.build_engine(cfg, StateStore.from_config(cfg))
    while True:
        preview = engine.preview()
        if preview.event is not None and sum(o.enabled for o in preview.options) >= OPTIONS:
            break
        engine.tick()
    snap = build_snapshot(preview, cfg, llm_cfg)
    snap["allowed_options"] = [o for o in snap["allowed_options"] if o["enabled"]][:OPTIONS]
    validate_snapshot(snap, cfg)
    return snap


def _smoke(provider_name, tmp_path, write_params):
    entry = yaml.safe_load(llm_config.DEFAULT_LLM_CONFIG.read_text(encoding="utf-8"))["providers"][provider_name]
    if not os.environ.get(entry["api_key_env"], "").strip():
        pytest.skip(f"{entry['api_key_env']} is not set")
    # Budget 20 s exceeds the default vote.preview_seconds (10), so the test raises it.
    params = write_params(tmp_path, {"vote": {"preview_seconds": BUDGET_SECONDS}})
    cfg = load_config(params, milestone=2)
    base = yaml.safe_load(llm_config.DEFAULT_LLM_CONFIG.read_text(encoding="utf-8"))
    path = tmp_path / "llm.yaml"
    path.write_text(yaml.safe_dump(deep_merge(base, {"provider": provider_name, **LIVE_OVERRIDES}),
                                   allow_unicode=True, sort_keys=False), encoding="utf-8")
    llm_cfg = llm_config.load_llm_config(path, cfg)
    snap = _small_snapshot(cfg, llm_cfg)

    provider = providers.build_provider(llm_cfg, cfg, seed=cfg.seed)
    calls = []
    send = provider.complete

    async def once(req):
        # A parameter downgrade would retry at once; the smoke test allows one request only.
        calls.append(req.stage)
        if len(calls) > 1:
            raise providers.ProviderError("http_4xx", retryable=False,
                                          detail="live smoke test sends one request only")
        return await send(req)

    provider.complete = once
    client = NarrativeClient(provider, llm_cfg, cfg)

    async def go():
        try:
            return await client.stage2(freeze(snap))
        finally:
            await provider.aclose()

    result = asyncio.run(go())
    print(f"\n[live] provider={llm_cfg.provider} model={llm_cfg.model} base_url={llm_cfg.base_url}")
    print(f"[live] requests={len(calls)} attempts={result.attempts} latency_ms={result.latency_ms} "
          f"json_mode={result.json_mode}")
    print(f"[live] usage={dict(result.usage) if result.usage else None}")
    print(f"[live] fallback={result.fallback} fallback_reason={result.fallback_reason} "
          f"warnings={list(result.warnings)}")
    for option in result.options:
        print(f"[live] option {option['option_id']}: {option['text']}")
    assert isinstance(result, Stage2Result)
    assert len(calls) == 1
    assert [o["option_id"] for o in result.options] == [o["option_id"] for o in snap["allowed_options"]]
    assert result.fallback or not result.fallback_reason


@pytest.mark.live
def test_openai_live(tmp_path, write_params):
    _smoke("openai", tmp_path, write_params)


@pytest.mark.live
def test_deepseek_live(tmp_path, write_params):
    _smoke("deepseek", tmp_path, write_params)
