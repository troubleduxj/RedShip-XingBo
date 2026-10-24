"""voice_cast presets resolve by character_id."""
from redship_engine.voice.cast import EXAMPLE_LINES, list_cast, load_voice_cast, resolve_preset


def test_six_presets_and_examples():
    cast = load_voice_cast()
    ids = list_cast(cast)
    assert ids == list(EXAMPLE_LINES.keys()) or set(ids) == set(EXAMPLE_LINES)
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
        assert cid in cast["examples"]


def test_unknown_id_raises():
    try:
        resolve_preset("xin_ai")
    except KeyError as e:
        assert "xin_ai" in str(e)
    else:
        raise AssertionError("expected KeyError for 薪/船长 id")
