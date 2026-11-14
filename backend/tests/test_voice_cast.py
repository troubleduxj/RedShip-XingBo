"""voice_cast presets resolve by character_id."""
from redship_engine.voice.cast import example_line, list_cast, load_voice_cast, resolve_preset


def test_six_presets_and_examples():
    cast = load_voice_cast()
    ids = list_cast(cast)
    assert set(ids) == set(cast["examples"])
    assert set(ids) == {
        "zhou_shenxing",
        "lin_zhiwan",
        "su_yan",
        "a_li",
        "chen_mo",
        "lu_ye",
    }
    assert cast.get("engine") == "edge-tts"
    for cid in ids:
        p = resolve_preset(cid, cast)
        assert p["voice"].startswith("zh-CN-")
        assert p["rate"].endswith("%")
        assert "Hz" in p["pitch"]
        assert example_line(cid, cast) == cast["examples"][cid]


def test_missing_example_raises():
    cast = {"presets": {"a": {"voice": "zh-CN-XiaoxiaoNeural"}}, "examples": {}}
    try:
        example_line("a", cast)
    except KeyError as e:
        assert "no example line" in str(e)
    else:
        raise AssertionError("expected KeyError when voice_cast.yaml has no example")


def test_unknown_id_raises():
    try:
        resolve_preset("xin_ai")
    except KeyError as e:
        assert "xin_ai" in str(e)
    else:
        raise AssertionError("expected KeyError for 薪/船长 id")
