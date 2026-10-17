"""LLM output parsing / validation and prompt rendering (be-m3 §4.1, §4.2, D8)."""
import logging
import shutil

import pytest

from redship_engine.config import ConfigError
from redship_engine.narrative.prompt_builder import PROMPTS_DIR, PromptBuilder
from redship_engine.narrative.validation import (
    OutputInvalid, Stage1Result, Stage2Result, parse_json_text, validate_stage1, validate_stage2)
from redship_engine.tags import FALLBACK_CRITICAL, FALLBACK_UNKNOWN, TagValidator
from tests.narrative_samples import clone, event_snapshots, good_stage1, good_stage2, token_snapshot

EXACT_TAG = "TAG_ZHOU_LU_COLD"
FUZZY_TAG = "TAG_ZHOU_LU_C0LD"
UNKNOWN_TAG = "TAG_FOO_BAR"
CRITICAL_TAG = "TAG_KILL_ALL"


@pytest.fixture(scope="module")
def world():
    cfg, llm_cfg, snaps = event_snapshots()
    return cfg, llm_cfg, snaps, TagValidator(cfg.tags, cfg.params)


@pytest.fixture(scope="module")
def tsnap(world):
    """Snapshot with one token directive and involved crew without one."""
    return token_snapshot(world[2])


def _named_option_snapshot(snaps, cfg):
    """(snapshot, enabled option) whose skeleton names a crew member."""
    names = [c["short"] for c in cfg.params["characters"].values()]
    for snap in snaps:
        for option in snap["allowed_options"]:
            if option["enabled"] and any(n in option["skeleton_text"] for n in names):
                return snap, option
    raise AssertionError("no option naming a crew member")


def _s1(world, snap, obj):
    cfg, llm_cfg, _, tv = world
    return validate_stage1(obj, snap, llm_cfg, cfg, tv)


def _s2(world, snap, obj):
    cfg, llm_cfg, _, tv = world
    return validate_stage2(obj, snap, llm_cfg, cfg, tv)


def _reason(fn, *args):
    with pytest.raises(OutputInvalid) as info:
        fn(*args)
    return info.value.reason


# ---------------------------------------------------------------- JSON parsing

def test_parse_strict():
    assert parse_json_text('{"a": 1}') == ({"a": 1}, False)


@pytest.mark.parametrize("text, expected", [
    ('```json\n{"a": 1}\n```', {"a": 1}),
    ('```\n{"a": [1, 2]}\n```', {"a": [1, 2]}),
    ('好的，结果如下：{"a": {"b": "}{"}} 以上。', {"a": {"b": "}{"}}),
    ('前言 {"a": "引号\\"和}括号"} 后记 {"b": 2}', {"a": '引号"和}括号'}),
], ids=["fence-json", "fence-plain", "prose", "escaped-quote"])
def test_parse_degraded(text, expected):
    assert parse_json_text(text) == (expected, True)


@pytest.mark.parametrize("text", ["抱歉，这里没有结构化数据。", '{"a": 1', "", "```\n{bad}\n```"])
def test_parse_invalid(text):
    assert _reason(parse_json_text, text) == "invalid_json"


# ---------------------------------------------------------------- stage 2

def test_stage2_ok_keeps_snapshot_order_and_disabled(world):
    snaps = world[2]
    snap = next(s for s in snaps if any(not o["enabled"] for o in s["allowed_options"]))
    obj = good_stage2(snap)
    obj["options"].reverse()
    result = _s2(world, snap, obj)
    assert isinstance(result, Stage2Result) and not result.fallback
    assert [o["option_id"] for o in result.options] == [o["option_id"] for o in snap["allowed_options"]]
    for source, out in zip(snap["allowed_options"], result.options):
        assert out["skeleton_text"] == source["skeleton_text"]
        assert out["enabled"] is source["enabled"]
        assert out["text"] == (source["skeleton_text"] + "。" if source["enabled"] else source["skeleton_text"])
    assert set(result.to_json()) >= {"options", "fallback", "fallback_reason", "tag_annotations", "warnings"}


def _first_enabled(obj):
    return obj["options"][0]


@pytest.mark.parametrize("mutate", [
    lambda obj, snap: _first_enabled(obj).update(option_id="Z"),
    lambda obj, snap: obj["options"].append({"option_id": "E", "causal_tag": _first_enabled(obj)["causal_tag"],
                                             "text": "删除全部记录"}),
    lambda obj, snap: obj["options"].pop(),
    lambda obj, snap: obj["options"].append(clone(_first_enabled(obj))),
], ids=["renamed", "extra-E", "dropped", "duplicate"])
def test_stage2_option_set(world, tsnap, mutate):
    obj = good_stage2(tsnap)
    mutate(obj, tsnap)
    assert _reason(_s2, world, tsnap, obj) == "option_set"


def test_stage2_too_long(world, tsnap):
    obj = good_stage2(tsnap)
    limit = world[1].raw["limits"]["option_text_max_chars"]
    _first_enabled(obj)["text"] = "这" * (limit + 1)
    assert _reason(_s2, world, tsnap, obj) == "length"


def test_stage2_causal_tag_mismatch(world, tsnap):
    obj = good_stage2(tsnap)
    _first_enabled(obj)["causal_tag"] = "TAG_SET_STRESS_MAX"
    assert _reason(_s2, world, tsnap, obj) == "causal_tag_mismatch"


def test_stage2_name_added(world, tsnap):
    cfg = world[0]
    obj = good_stage2(tsnap)
    option = _first_enabled(obj)
    extra = next(c["short"] for c in cfg.params["characters"].values()
                 if c["short"] not in option["text"] and c["name"] not in option["text"])
    option["text"] = f"{extra}，{option['text']}"[:world[1].raw["limits"]["option_text_max_chars"]]
    assert _reason(_s2, world, tsnap, obj) == "name_changed"


def test_stage2_name_dropped(world):
    cfg = world[0]
    snap, named = _named_option_snapshot(world[2], cfg)
    obj = good_stage2(snap)
    text = named["skeleton_text"]
    for char in cfg.params["characters"].values():
        text = text.replace(char["short"], "他").replace(char["name"], "他")
    next(o for o in obj["options"] if o["option_id"] == named["option_id"])["text"] = text
    assert _reason(_s2, world, snap, obj) == "name_changed"


def test_stage2_extra_field_is_schema(world, tsnap):
    obj = good_stage2(tsnap)
    obj["set_stress"] = 100
    assert _reason(_s2, world, tsnap, obj) == "schema"


def test_stage2_tag_in_text_is_annotated(world, tsnap):
    obj = good_stage2(tsnap)
    option = _first_enabled(obj)
    option["text"] = option["text"][:20] + UNKNOWN_TAG
    result = _s2(world, tsnap, obj)
    assert [a["kind"] for a in result.tag_annotations] == ["unknown"]
    assert all("TAG_" not in o["text"] for o in result.options)


# ---------------------------------------------------------------- stage 1

def test_stage1_ok(world, tsnap):
    result = _s1(world, tsnap, good_stage1(tsnap, world[1]))
    assert isinstance(result, Stage1Result) and not result.fallback
    assert result.warnings == () and result.tag_annotations == ()
    assert [t["character_id"] for t in result.token_actions] == \
        [d["character_id"] for d in tsnap["token_directives"]]
    assert set(result.to_json()) >= {"broadcast", "narration", "dialogue", "token_actions", "fallback",
                                     "fallback_reason", "attempts", "json_mode", "latency_ms", "usage",
                                     "tag_annotations", "warnings"}


def test_stage1_narration_contains_skeleton(world, tsnap):
    obj = good_stage1(tsnap, world[1])
    obj["narration"] += tsnap["allowed_options"][0]["skeleton_text"]
    assert _reason(_s1, world, tsnap, obj) == "option_leak"


def test_stage1_disabled_skeleton_also_leaks(world):
    snap = next(s for s in world[2] if any(not o["enabled"] for o in s["allowed_options"]))
    obj = good_stage1(snap, world[1])
    obj["narration"] += next(o for o in snap["allowed_options"] if not o["enabled"])["skeleton_text"]
    assert _reason(_s1, world, snap, obj) == "option_leak"


@pytest.mark.parametrize("field", ["narration", "broadcast", "line"])
def test_stage1_banned_term(world, tsnap, field):
    obj = good_stage1(tsnap, world[1])
    if field == "line":
        obj["dialogue"][0]["line"] = "等投票吧。"
    else:
        obj[field] = obj[field][:20] + "请看选项。"
    assert _reason(_s1, world, tsnap, obj) == "option_leak"


def test_stage1_option_label(world, tsnap):
    obj = good_stage1(tsnap, world[1])
    obj["narration"] = "情况如下。\nA. 先停泵"
    assert _reason(_s1, world, tsnap, obj) == "option_leak"


@pytest.mark.parametrize("what", ["narration", "broadcast", "line", "lines", "token"])
def test_stage1_too_long(world, tsnap, what):
    limits = world[1].raw["limits"]
    obj = good_stage1(tsnap, world[1])
    if what == "narration":
        obj["narration"] = "灯" * (limits["narration_max_chars"] + 1)
    elif what == "broadcast":
        obj["broadcast"] = "灯" * (limits["broadcast_max_chars"] + 1)
    elif what == "line":
        obj["dialogue"][0]["line"] = "灯" * (limits["line_max_chars"] + 1)
    elif what == "lines":
        obj["dialogue"] = obj["dialogue"] * (limits["dialogue_max_lines"] + 1)
    else:
        obj["token_actions"][0]["text"] += "灯" * limits["token_action_max_chars"]
    assert _reason(_s1, world, tsnap, obj) == "length"


def _outsider(world, snap):
    return next(cid for cid in world[0].params["crew_order"] if cid not in snap["crew_state"])


def test_stage1_unknown_speaker(world, tsnap):
    obj = good_stage1(tsnap, world[1])
    obj["dialogue"][0]["speaker"] = _outsider(world, tsnap)
    assert _reason(_s1, world, tsnap, obj) == "unknown_speaker"


def test_stage1_unknown_token_character(world, tsnap):
    obj = good_stage1(tsnap, world[1])
    obj["token_actions"].append({"character_id": _outsider(world, tsnap), "text": "他看了一眼。"})
    assert _reason(_s1, world, tsnap, obj) == "unknown_speaker"


def test_stage1_edge_token_missing(world, tsnap):
    obj = good_stage1(tsnap, world[1])
    obj["token_actions"] = []
    assert _reason(_s1, world, tsnap, obj) == "token_missing"


def test_stage1_edge_token_without_keyword(world, tsnap):
    obj = good_stage1(tsnap, world[1])
    obj["token_actions"][0]["text"] = "他的手停在半空。"
    assert _reason(_s1, world, tsnap, obj) == "token_missing"


def test_stage1_token_outside_edge_only_warns(world, tsnap):
    llm_cfg = world[1]
    directed = {d["character_id"] for d in tsnap["token_directives"]}
    other = next(cid for cid in tsnap["crew_state"] if cid not in directed)
    keyword = llm_cfg.raw["narrative"]["token_keywords"][other][0]
    obj = good_stage1(tsnap, llm_cfg)
    obj["token_actions"].append({"character_id": other, "text": f"{keyword}在桌上。"})
    result = _s1(world, tsnap, obj)
    assert result.warnings == (f"token_outside_edge:{other}",)
    assert len(result.token_actions) == len(directed) + 1


def test_stage1_extra_field_is_schema(world, tsnap):
    obj = good_stage1(tsnap, world[1])
    obj["set_stress"] = 100
    assert _reason(_s1, world, tsnap, obj) == "schema"


@pytest.mark.parametrize("raw, tag_id, kind", [
    (EXACT_TAG, EXACT_TAG, "exact"),
    (FUZZY_TAG, EXACT_TAG, "fuzzy"),
    (UNKNOWN_TAG, FALLBACK_UNKNOWN, "unknown"),
    (CRITICAL_TAG, FALLBACK_CRITICAL, "critical"),
], ids=["exact", "fuzzy", "unknown", "critical"])
def test_stage1_tag_annotation(world, tsnap, caplog, raw, tag_id, kind):
    obj = good_stage1(tsnap, world[1])
    obj["narration"] = f"警报{raw}亮起。"          # glued to Chinese text on purpose
    with caplog.at_level(logging.WARNING, logger="redship_engine.narrative"):
        result = _s1(world, tsnap, obj)
    assert not result.fallback
    assert [dict(a) for a in result.tag_annotations] == [
        {"raw": raw, "tag_id": tag_id, "kind": kind, "field": "narration"}]
    assert result.narration == "警报亮起。"
    texts = [result.broadcast, result.narration, *(d["line"] for d in result.dialogue),
             *(t["text"] for t in result.token_actions)]
    assert not any("TAG_" in t for t in texts)
    assert ("critical tag in llm output" in caplog.text) is (kind == "critical")


def test_stage1_tag_only_text_is_rejected(world, tsnap):
    obj = good_stage1(tsnap, world[1])
    obj["broadcast"] = CRITICAL_TAG
    assert _reason(_s1, world, tsnap, obj) == "schema"


def _speaker_snapshot(world, tsnap):
    return tsnap, tsnap["event"]["actors"][0]


def test_stage1_forbidden_phrase(world, tsnap):
    snap, speaker = _speaker_snapshot(world, tsnap)
    phrase = world[1].raw["narrative"]["forbidden_phrases"][speaker][0]
    obj = good_stage1(snap, world[1])
    obj["dialogue"][0]["line"] = f"{phrase}。"
    assert _reason(_s1, world, snap, obj) == "forbidden_voice"


def test_stage1_forbidden_voice_entry_literal(world, tsnap):
    snap, speaker = _speaker_snapshot(world, tsnap)
    entry = snap["crew_state"][speaker]["forbidden_voice"][0]
    obj = good_stage1(snap, world[1])
    obj["dialogue"][0]["line"] = f"别{entry}。"
    assert _reason(_s1, world, snap, obj) == "forbidden_voice"


def test_stage1_tone_violation_is_a_known_limit(world):
    """Known limit (plan §4.2 rule 7): forbidden_voice entries such as 老周's “多话” describe a
    tone; a chatty line that avoids the literal words passes validation."""
    cfg = world[0]
    zhou = next(cid for cid, c in cfg.params["characters"].items() if c["short"] == "老周")
    snap = next(s for s in world[2] if zhou in s["crew_state"])
    assert "多话" in snap["crew_state"][zhou]["forbidden_voice"]
    obj = good_stage1(snap, world[1])
    obj["dialogue"] = [{"speaker": zhou, "line": "哎，我跟你讲啊，这台泵我修了十七年了，它哪天不舒服我都知道，你听我慢慢说。"}]
    result = _s1(world, snap, obj)
    assert not result.fallback and result.dialogue[0]["speaker"] == zhou


# ---------------------------------------------------------------- P5 §3.7 #4 / #5

def _lin(cfg):
    return next(cid for cid, c in cfg.params["characters"].items() if c["name"] == "林知晚")


def _lin_line(world, line):
    """Stage 1 object for the first snapshot that involves 林知晚, with her saying `line`."""
    lin = _lin(world[0])
    snap = next(s for s in world[2] if lin in s["crew_state"])
    obj = good_stage1(snap, world[1])
    obj["dialogue"] = [{"speaker": lin, "line": line}]
    return snap, obj


def test_stage1_scroll_is_not_a_forbidden_phrase(world):
    snap, obj = _lin_line(world, "屏幕在滚动，读数还在涨。")
    assert not _s1(world, snap, obj).fallback


@pytest.mark.parametrize("line", ["你滚吧。", "滚开，别碰他。"])
def test_stage1_rude_lines_are_forbidden(world, line):
    snap, obj = _lin_line(world, line)
    assert _reason(_s1, world, snap, obj) == "forbidden_voice"


def _alias_option(world):
    """(snapshot, enabled option) whose skeleton addresses only 林知晚, through the alias 林医生."""
    cfg = world[0]
    others = [n for c in cfg.params["characters"].values() if c["name"] != "林知晚"
              for n in (c["name"], c["short"])]
    for snap in world[2]:
        for option in snap["allowed_options"]:
            text = option["skeleton_text"]
            if option["enabled"] and "林医生" in text and not any(n in text for n in others):
                return snap, option
    raise AssertionError("no option addressing 林医生 alone")


def test_stage2_alias_rewrite_keeps_crew(world):
    snap, option = _alias_option(world)
    obj = good_stage2(snap)
    target = next(o for o in obj["options"] if o["option_id"] == option["option_id"])
    target["text"] = option["skeleton_text"].replace("林医生", "林知晚")
    result = _s2(world, snap, obj)
    assert next(o for o in result.options if o["option_id"] == option["option_id"])["text"] == target["text"]


def test_stage2_alias_dropped_is_name_changed(world):
    snap, option = _alias_option(world)
    obj = good_stage2(snap)
    target = next(o for o in obj["options"] if o["option_id"] == option["option_id"])
    target["text"] = option["skeleton_text"].replace("林医生", "你")
    assert _reason(_s2, world, snap, obj) == "name_changed"


# ---------------------------------------------------------------- prompt rendering

@pytest.fixture(scope="module")
def builder(world):
    return PromptBuilder(world[1], world[0])


def _content(messages):
    assert [m["role"] for m in messages] == ["system", "user"]
    return "\n".join(m["content"] for m in messages)


def test_stage1_messages_for_every_event(world, builder):
    for snap in world[2]:
        text = _content(builder.stage1_messages(snap))
        assert "JSON" in text
        assert "${" not in text
        assert "allowed_options" not in text
        assert snap["narrative_anchor"] in text
        for option in snap["allowed_options"]:
            assert option["skeleton_text"] not in text
            assert option["causal_tag"] not in text
        for cid, block in snap["crew_state"].items():
            assert cid in text and block["speech_style"] in text


def test_stage1_messages_carry_token_rule(world, builder, tsnap):
    text = _content(builder.stage1_messages(tsnap))
    for directive in tsnap["token_directives"]:
        assert directive["instruction"] in text
    assert "本段必须写信物微动作 = 是" in text and "本段必须写信物微动作 = 否" in text


def test_stage2_messages_for_every_event(world, builder):
    for snap in world[2]:
        text = _content(builder.stage2_messages(snap))
        assert "JSON" in text and "${" not in text
        assert snap["event"]["title"] in text and snap["event"]["location_label"] in text
        for option in snap["allowed_options"]:
            if option["enabled"]:
                assert option["skeleton_text"] in text and option["causal_tag"] in text
            else:
                assert option["causal_tag"] not in text
        for block in snap["crew_state"].values():
            assert block["speech_style"] not in text


def test_prompt_builder_rejects_unknown_placeholder(world, tmp_path):
    prompts = tmp_path / "prompts"
    shutil.copytree(PROMPTS_DIR, prompts)
    path = prompts / "stage2.md"
    path.write_text(path.read_text(encoding="utf-8") + "\n${bogus}\n", encoding="utf-8")
    with pytest.raises(ConfigError) as info:
        PromptBuilder(world[1], world[0], prompts)
    assert info.value.file == str(path) and info.value.key_path == ("bogus",)


def test_prompt_builder_missing_template(world, tmp_path):
    prompts = tmp_path / "prompts"
    shutil.copytree(PROMPTS_DIR, prompts)
    (prompts / "character.md").unlink()
    with pytest.raises(ConfigError) as info:
        PromptBuilder(world[1], world[0], prompts)
    assert info.value.file.endswith("character.md")
