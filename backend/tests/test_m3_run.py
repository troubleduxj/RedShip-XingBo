"""--run N (M3, be-m3 §5.3 / §7): outputs, byte-identity with --fast-forward, determinism,
CLI error paths. Offline: mock provider, plus one in-process run through the OpenAI-compatible
provider over httpx.MockTransport (SSE stream for stage 1)."""
import asyncio
import json
import os
import subprocess
import sys

import httpx
import pytest
import yaml

from redship_engine import cli, export, m3_runner, rule_engine
from redship_engine.config import freeze, load_config
from redship_engine.narrative import llm_config, providers, secrets
from redship_engine.narrative.llm_client import NarrativeClient
from redship_engine.state_store import StateStore
from tests.conftest import BACKEND_DIR, FAKE_KEY, deep_merge
from tests.narrative_samples import write_llm

ROUNDS = 30
OUTPUT_FILES = ("simulation_out.csv", "simulation_log.jsonl", "narrative_log.jsonl", "narrative_script.md")
SIM_FILES = OUTPUT_FILES[:2]
ENTRY_KEYS = {"round", "event_id", "title", "snapshot_sha256", "snapshot_summary", "state_hash_before",
              "state_hash_after", "provider", "model", "stage1", "stage2", "chosen_option", "chosen_text",
              "total_latency_ms", "warnings"}
STAGE_META = {"fallback", "fallback_reason", "attempts", "json_mode", "latency_ms", "usage",
              "tag_annotations", "warnings"}
STAGE1_KEYS = {"broadcast", "narration", "dialogue", "token_actions"} | STAGE_META
STAGE2_KEYS = {"options"} | STAGE_META
# Fast retries so invalid_json / timeout runs stay short; timeout budget 0.2 s.
FAST = {"backoff": {"base_seconds": 0.01, "max_seconds": 0.02}}
BEHAVIORS = {
    "normal": {},
    "malicious": {},
    "invalid_json": {},
    "timeout": {"budget": {"stage1_seconds": 0.2, "stage2_seconds": 0.2}},
}


def _run(*args, timeout=300):
    return subprocess.run([sys.executable, "-m", "redship_engine", *map(str, args)],
                          cwd=BACKEND_DIR, capture_output=True, timeout=timeout)


def _ok(proc):
    assert proc.returncode == 0, proc.stderr.decode("utf-8", "replace")
    return proc


def _write_llm(path, behavior):
    base = yaml.safe_load(llm_config.DEFAULT_LLM_CONFIG.read_text(encoding="utf-8"))
    overrides = deep_merge(FAST, {"providers": {"mock": {"behavior": behavior}}, **BEHAVIORS[behavior]})
    path.write_text(yaml.safe_dump(deep_merge(base, overrides), allow_unicode=True, sort_keys=False),
                    encoding="utf-8")
    return path


def _lines(path):
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines()]


def _strip_latency(obj):
    if isinstance(obj, dict):
        return {k: _strip_latency(v) for k, v in obj.items() if not k.endswith("latency_ms")}
    if isinstance(obj, list):
        return [_strip_latency(v) for v in obj]
    return obj


@pytest.fixture(scope="module")
def fast_forward_dir(tmp_path_factory):
    out = tmp_path_factory.mktemp("ff")
    _ok(_run("--fast-forward", ROUNDS, "--out-dir", out))
    return out


@pytest.fixture(scope="module")
def m3_runs(tmp_path_factory):
    """behavior -> (out dir, completed process); each behavior runs once per module."""
    cache = {}

    def get(behavior):
        if behavior not in cache:
            root = tmp_path_factory.mktemp(f"m3_{behavior}")
            cfg_path = _write_llm(root / "llm.yaml", behavior)
            out = root / "out"
            cache[behavior] = (out, _ok(_run("--run", ROUNDS, "--llm", "mock", "--llm-config", cfg_path,
                                             "--out-dir", out)))
        return cache[behavior]
    return get


@pytest.fixture(scope="module")
def normal_run(tmp_path_factory):
    out = tmp_path_factory.mktemp("m3_default")
    proc = _ok(_run("--run", ROUNDS, "--llm", "mock", "--out-dir", out))
    return out, proc


def test_run_writes_four_files(normal_run):
    out, proc = normal_run
    for name in OUTPUT_FILES:
        assert (out / name).is_file(), name
    assert len(proc.stdout.decode("utf-8").splitlines()) == ROUNDS


def test_narrative_jsonl_one_line_per_event(normal_run):
    out, _ = normal_run
    records = _lines(out / "simulation_log.jsonl")
    events = [r for r in records if r["event"] is not None]
    entries = _lines(out / "narrative_log.jsonl")
    assert events and len(entries) == len(events)
    for entry, rec in zip(entries, events):
        assert set(entry) == ENTRY_KEYS
        assert set(entry["stage1"]) == STAGE1_KEYS and set(entry["stage2"]) == STAGE2_KEYS
        assert entry["round"] == rec["round"] and entry["event_id"] == rec["event"]["event_id"]
        assert entry["chosen_option"] == rec["event"]["chosen_option"]
        assert entry["provider"] == "mock" and entry["model"] == "mock-narrator-1"
        assert len(entry["snapshot_sha256"]) == 64
        assert entry["state_hash_before"] == entry["state_hash_after"]
        assert entry["snapshot_summary"]["required_fields_ok"] is True
        assert entry["warnings"] == []
        for stage in ("stage1", "stage2"):
            assert entry[stage]["fallback"] is False and entry[stage]["usage"]["estimated"] is True
            assert isinstance(entry[stage]["latency_ms"], int)
        polished = {o["option_id"]: o["text"] for o in entry["stage2"]["options"]}
        assert entry["chosen_text"] == polished[entry["chosen_option"]]
        assert [o["option_id"] for o in entry["stage2"]["options"]] == \
            [o["option_id"] for o in rec["event"]["options"]]


def test_markdown_script_sections(normal_run):
    out, _ = normal_run
    script = (out / "narrative_script.md").read_text(encoding="utf-8")
    assert "sk-" not in script and "api_key" not in script
    entries = {e["round"]: e for e in _lines(out / "narrative_log.jsonl")}
    sections = {}
    for block in script.split("\n## ")[1:]:
        head = block.split(" 回合", 1)[0]
        sections[int(head.removeprefix("第 "))] = block
    assert set(sections) == set(entries)
    for round_no, entry in entries.items():
        block = sections[round_no]
        s1, s2 = entry["stage1"], entry["stage2"]
        assert block.startswith(f"第 {round_no} 回合 · {entry['title']}（")
        assert f"> {s1['broadcast']}" in block
        assert s1["narration"] in block
        assert "选项：" in block
        for o in s2["options"]:
            if o["enabled"]:
                assert f"- {o['option_id']}. {o['text']}（原：{o['skeleton_text']}）" in block
            else:
                assert f"- {o['option_id']}. ~~{o['skeleton_text']}~~（未解锁：" in block
        assert f"船长的选择：{entry['chosen_option']}. {entry['chosen_text']}" in block
    # Quiet rounds collapse into ranges, e.g. "*第 1–3 回合：船上无事。*".
    quiet = [line for line in script.splitlines() if line.endswith("船上无事。*")]
    assert quiet and all(line.startswith("*第 ") for line in quiet)


@pytest.mark.parametrize("behavior", list(BEHAVIORS))
def test_run_simulation_files_equal_fast_forward(behavior, m3_runs, fast_forward_dir):
    out, _ = m3_runs(behavior)
    for name in SIM_FILES:
        assert (out / name).read_bytes() == (fast_forward_dir / name).read_bytes(), name
    entries = _lines(out / "narrative_log.jsonl")
    assert entries and all(e["state_hash_before"] == e["state_hash_after"] for e in entries)
    if behavior in ("invalid_json", "timeout"):
        reason = "invalid_json" if behavior == "invalid_json" else "budget_exceeded"
        for e in entries:
            for stage in ("stage1", "stage2"):
                assert e[stage]["fallback"] is True and e[stage]["fallback_reason"] == reason
        script = (out / "narrative_script.md").read_text(encoding="utf-8")
        assert f"（阶段1 兜底：{reason}）" in script and f"（阶段2 兜底：{reason}）" in script
    if behavior == "malicious":
        text = (out / "narrative_log.jsonl").read_text(encoding="utf-8")
        for e in entries:
            assert providers.MALICIOUS_OPTION_ID not in [o["option_id"] for o in e["stage2"]["options"]]
            assert e["chosen_text"] != providers.MALICIOUS_OPTION_TEXT
        assert "set_stress" not in text and "set_affinity" not in text


def _sse(text, usage):
    chunks = [{"choices": [{"delta": {"reasoning_content": "思考", "content": text[i:i + 7]}}]}
              for i in range(0, len(text), 7)]
    chunks.append({"choices": [], "usage": usage})
    lines = [f"data: {json.dumps(c, ensure_ascii=False)}" for c in chunks] + ["data: [DONE]"]
    return ("\n\n".join(lines) + "\n\n").encode("utf-8")


def test_run_through_openai_compatible_provider(tmp_path, monkeypatch, fast_forward_dir):
    """Seam of FEAT-001..004: runner -> snapshot -> NarrativeClient (stage 1 streamed) ->
    OpenAICompatibleProvider (deepseek config) -> SSE / JSON parsing -> validation -> export.
    The transport answers with MockProvider text for the snapshot being narrated."""
    cfg = load_config(milestone=2)
    llm_cfg = write_llm(tmp_path, cfg, {**FAST, "provider": "deepseek",
                                        "rate_limit": {"requests_per_minute": 6000}})
    assert llm_cfg.raw["stream"] is True
    narrator = providers.MockProvider(llm_config.load_llm_config(None, cfg), cfg, seed=cfg.seed)
    current, bodies = {}, []
    build = m3_runner.build_snapshot

    def capture(*args, **kwargs):
        current["snapshot"] = build(*args, **kwargs)
        return current["snapshot"]

    monkeypatch.setattr(m3_runner, "build_snapshot", capture)
    usage = {"prompt_tokens": 10, "completion_tokens": 5, "total_tokens": 15}

    async def respond(request):
        assert request.url == "https://api.deepseek.com/chat/completions"
        assert request.headers["authorization"] == f"Bearer {FAKE_KEY}"
        body = json.loads(request.content)
        bodies.append(body)
        stage = providers.STAGE1 if body["stream"] else providers.STAGE2
        req = providers.ChatRequest(stage=stage, messages=tuple(body["messages"]), max_tokens=1,
                                    temperature=None, json_mode=True, context=freeze(current["snapshot"]))
        text = (await narrator.complete(req)).text
        if body["stream"]:
            return httpx.Response(200, content=_sse(text, usage), headers={"content-type": "text/event-stream"})
        return httpx.Response(200, json={"choices": [{"message": {"content": text}, "finish_reason": "stop"}],
                                         "usage": usage})

    provider = providers.build_provider(llm_cfg, cfg, seed=cfg.seed, transport=httpx.MockTransport(respond),
                                        env={llm_cfg.api_key_env: FAKE_KEY})
    engine = rule_engine.build_engine(cfg, StateStore.from_config(cfg))
    out = tmp_path / "out"
    out.mkdir()
    with export.CsvWriter(out / SIM_FILES[0], cfg.params["crew_order"]) as csv_out, \
            export.JsonlWriter(out / SIM_FILES[1]) as jsonl_out:
        code = asyncio.run(m3_runner.run(engine, cfg, llm_cfg, NarrativeClient(provider, llm_cfg, cfg),
                                         ROUNDS, out, csv_out, jsonl_out))
    assert code == m3_runner.EXIT_OK
    for name in SIM_FILES:
        assert (out / name).read_bytes() == (fast_forward_dir / name).read_bytes(), name

    entries = _lines(out / llm_cfg.raw["output"]["narrative_jsonl"])
    assert entries and len(bodies) == 2 * len(entries)
    streamed = [b for b in bodies if b["stream"]]
    assert len(streamed) == len(entries) and all(b["stream_options"] == {"include_usage": True} for b in streamed)
    for body in bodies:
        assert body["model"] == "deepseek-flash" and body["thinking"] == {"type": "disabled"}
        assert body["response_format"] == {"type": "json_object"}
    for e in entries:
        assert e["provider"] == "deepseek" and e["model"] == "deepseek-flash"
        assert e["state_hash_before"] == e["state_hash_after"]
        for stage in ("stage1", "stage2"):
            assert e[stage]["fallback"] is False, e[stage]
            assert e[stage]["attempts"] == 1 and e[stage]["json_mode"] is True
            assert e[stage]["usage"] == usage
        assert "思考" not in e["stage1"]["narration"]
    written = "".join((out / n).read_text(encoding="utf-8") for n in llm_cfg.raw["output"].values())
    assert FAKE_KEY not in written and "FAKEKEY" not in written


def test_same_seed_runs_are_identical_without_latency(normal_run, m3_runs):
    first, _ = normal_run
    second, _ = m3_runs("normal")
    a = _lines(first / "narrative_log.jsonl")
    b = _lines(second / "narrative_log.jsonl")
    assert _strip_latency(a) == _strip_latency(b)
    assert (first / "narrative_script.md").read_text(encoding="utf-8") == \
        (second / "narrative_script.md").read_text(encoding="utf-8")


# ---------------------------------------------------------------- CLI paths

def _boom(*args, **kwargs):
    raise AssertionError("must not be called in --fast-forward")


def test_fast_forward_never_builds_provider(tmp_path, monkeypatch, capsys):
    monkeypatch.setattr(providers, "build_provider", _boom)
    monkeypatch.setattr(llm_config, "load_llm_config", _boom)
    code = cli.main(["--fast-forward", "5", "--out-dir", str(tmp_path), "--llm", "openai",
                     "--model", "x", "--llm-config", str(tmp_path / "missing.yaml")])
    assert code == 0
    assert "note: --fast-forward skips LLM" in capsys.readouterr().err
    assert not (tmp_path / "narrative_log.jsonl").exists()


def test_fast_forward_without_llm_options_prints_no_note(tmp_path, capsys):
    assert cli.main(["--fast-forward", "2", "--out-dir", str(tmp_path)]) == 0
    assert "skips LLM" not in capsys.readouterr().err


def test_run_needs_milestone_2(tmp_path):
    proc = _run("--run", 3, "--milestone", 1, "--out-dir", tmp_path)
    assert proc.returncode == 1
    assert "engine.milestone" in proc.stderr.decode("utf-8")


def test_run_missing_key_exit_1(tmp_path, monkeypatch, capsys):
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    code = cli.main(["--run", "1", "--llm", "openai", "--env-file", str(tmp_path / "no.env"),
                     "--out-dir", str(tmp_path / "o")])
    assert code == 1
    assert capsys.readouterr().err == "config error: missing API key env var OPENAI_API_KEY\n"
    assert not (tmp_path / "o").exists()


def test_run_env_file_supplies_key_without_network(tmp_path, monkeypatch, fake_key):
    """The --env-file is read only for remote providers; here the key comes from it and
    build_provider is stubbed so nothing is sent."""
    monkeypatch.delenv("DEEPSEEK_API_KEY", raising=False)
    env_file = tmp_path / "x.env"
    env_file.write_text(f"DEEPSEEK_API_KEY={fake_key}\n", encoding="utf-8")
    seen = {}

    def stub(llm_cfg, cfg, *, seed, **kwargs):
        seen["has_key"] = os.environ.get(llm_cfg.api_key_env) == fake_key
        raise secrets.MissingApiKey("STUB_STOP")

    monkeypatch.setattr(providers, "build_provider", stub)
    code = cli.main(["--run", "1", "--llm", "deepseek", "--env-file", str(env_file),
                     "--out-dir", str(tmp_path / "o")])
    assert code == 1 and seen == {"has_key": True}


def test_run_bad_llm_config_exit_1(tmp_path):
    bad = tmp_path / "llm.yaml"
    bad.write_text("provider: mock\n", encoding="utf-8")
    proc = _run("--run", 2, "--llm-config", bad, "--out-dir", tmp_path / "o")
    assert proc.returncode == 1
    assert str(bad) in proc.stderr.decode("utf-8")
