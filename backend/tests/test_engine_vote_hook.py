"""RuleEngine.tick(chosen_option_id) and RoundPreview.auto_scores / auto_choice (P5 D2 / D3)."""
import json

import pytest

from redship_engine import rule_engine, tags
from redship_engine.config import load_config, thaw
from redship_engine.state_store import StateStore

ROUNDS = 200


def _engine(cfg):
    return rule_engine.build_engine(cfg, StateStore.from_config(cfg))


def _dump(record):
    return json.dumps(record.to_json(), ensure_ascii=False, sort_keys=True)


@pytest.fixture(scope="module")
def cfg():
    return load_config(milestone=2)


@pytest.fixture(scope="module")
def reference(cfg):
    """[(preview, record)] of a plain 200-round run."""
    engine = _engine(cfg)
    rows = []
    for _ in range(ROUNDS):
        preview = engine.preview()
        rows.append((preview, engine.tick()))
    return rows


def _at(cfg, round_no):
    """Engine whose next tick is round_no (plain ticks before)."""
    engine = _engine(cfg)
    for _ in range(round_no - 1):
        engine.tick()
    return engine


def _round_where(reference, predicate):
    for preview, record in reference:
        if predicate(preview):
            return preview
    pytest.skip("no matching round in the reference run")


def test_tick_none_is_byte_identical(cfg, reference):
    engine = _engine(cfg)
    for _, record in reference:
        voted = engine.tick(chosen_option_id=None)
        assert _dump(voted) == _dump(record)
        if voted.event is not None:
            assert "decision_source" not in voted.event and "auto_choice" not in voted.event


def test_preview_auto_scores_match_tick(reference):
    events = 0
    for preview, record in reference:
        if record.event is None:
            assert dict(preview.auto_scores) == {} and preview.auto_choice is None
            continue
        events += 1
        scores = {o["option_id"]: o["score"] for o in record.event["options"] if o["score"] is not None}
        assert dict(preview.auto_scores) == scores
        assert preview.auto_choice == record.event["chosen_option"]
    assert events > 10


def test_vote_for_other_enabled_option(cfg, reference):
    preview = _round_where(reference, lambda p: p.event is not None and any(
        o.enabled and o.option_id != p.auto_choice for o in p.options))
    option = next(o for o in preview.options if o.enabled and o.option_id != preview.auto_choice)
    engine = _at(cfg, preview.round)
    record = engine.tick(chosen_option_id=option.option_id)
    event = record.event
    assert event["chosen_option"] == option.option_id and event["causal_tag"] == option.causal_tag
    assert event["decision_source"] == "vote" and event["auto_choice"] == preview.auto_choice
    assert "vote_option_rejected" not in record.warnings
    # Effects are those of the voted option's tag.
    bundle = tags.TagResolver(cfg.tags, cfg.params).resolve(option)
    totals = {}
    for d in bundle.affinity:
        totals[(d.source, d.target)] = totals.get((d.source, d.target), 0.0) + d.delta
    assert {(e["source"], e["target"]): e["delta"] for e in record.effects["affinity"]} == totals
    # Scores are still recorded for every enabled option.
    assert {o["option_id"]: o["score"] for o in event["options"] if o["score"] is not None} == \
        dict(preview.auto_scores)


def test_vote_for_auto_choice_marks_source(cfg, reference):
    preview = _round_where(reference, lambda p: p.event is not None)
    record = _at(cfg, preview.round).tick(chosen_option_id=preview.auto_choice)
    plain = dict(reference[preview.round - 1][1].to_json())
    voted = record.to_json()
    assert voted["event"].pop("decision_source") == "vote"
    assert voted["event"].pop("auto_choice") == preview.auto_choice
    assert json.dumps(voted, sort_keys=True, ensure_ascii=False) == \
        json.dumps(plain, sort_keys=True, ensure_ascii=False)


def _rejected(cfg, reference, preview, option_id):
    engine = _at(cfg, preview.round)
    record = engine.tick(chosen_option_id=option_id)
    plain = reference[preview.round - 1][1]
    assert "vote_option_rejected" in record.warnings
    return record, plain


@pytest.mark.parametrize("option_id", ["E", "a", ""])
def test_unknown_option_falls_back_to_auto(cfg, reference, option_id):
    preview = _round_where(reference, lambda p: p.event is not None)
    record, plain = _rejected(cfg, reference, preview, option_id)
    assert record.event["chosen_option"] == plain.event["chosen_option"]
    assert record.event["decision_source"] == "auto_agent_fallback"
    assert record.event["auto_choice"] == plain.event["chosen_option"]
    assert thaw(record.crew) == thaw(plain.crew)


def test_disabled_option_falls_back_to_auto(cfg, reference):
    preview = _round_where(reference, lambda p: p.event is not None and any(not o.enabled for o in p.options))
    disabled = next(o for o in preview.options if not o.enabled)
    record, plain = _rejected(cfg, reference, preview, disabled.option_id)
    assert record.event["chosen_option"] == plain.event["chosen_option"] != disabled.option_id
    assert record.event["decision_source"] == "auto_agent_fallback"


def test_vote_in_quiet_round_is_ignored(cfg, reference):
    preview = _round_where(reference, lambda p: p.event is None)
    record, plain = _rejected(cfg, reference, preview, "A")
    assert record.event is None
    voted = record.to_json()
    voted["warnings"].remove("vote_option_rejected")
    assert voted == plain.to_json()


def test_preview_does_not_mutate_after_scoring(cfg):
    engine = _engine(cfg)
    for _ in range(30):
        before = thaw(engine.view())
        preview = engine.preview()
        assert thaw(engine.view()) == before
        if preview.event is not None:
            assert preview.auto_choice in preview.auto_scores
        engine.tick()
