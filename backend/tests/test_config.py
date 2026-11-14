import pytest

from redship_engine import hashrng
from redship_engine.config import ConfigError, load_config
from tests.conftest import DELETE

CREW = ("zhou_shenxing", "lin_zhiwan", "su_yan", "a_li", "chen_mo", "lu_ye")


def _error(params_path=None, init_state_path=None, **kw) -> ConfigError:
    with pytest.raises(ConfigError) as info:
        load_config(params_path, init_state_path, **kw)
    return info.value


def test_package_config_loads(cfg_m1):
    assert cfg_m1.milestone == 1
    assert tuple(cfg_m1.params["crew_order"]) == CREW
    assert cfg_m1.seed == cfg_m1.params["engine"]["seed"]
    assert len(cfg_m1.params["characters"]) == 6
    assert len(cfg_m1.params["semantic_tag_to_ocean"]) == 19


def test_config_is_frozen(cfg_m1):
    with pytest.raises(TypeError):
        cfg_m1.params["crew_order"] = ()
    with pytest.raises(TypeError):
        cfg_m1.params["stress_dynamics"]["work_inc"]["zhou_shenxing"] = 99
    with pytest.raises(AttributeError):
        cfg_m1.milestone = 2


def test_overrides_for_milestone_and_seed():
    cfg = load_config(milestone=1, seed=7)
    assert cfg.milestone == 1 and cfg.seed == 7


@pytest.mark.parametrize(
    "overrides, key_path",
    [
        ({"bogus": 1}, ("bogus",)),
        ({"stress_dynamics": {"bogus": 1}}, ("stress_dynamics", "bogus")),
        ({"characters": {"su_yan": {"nickname": "x"}}}, ("characters", "su_yan", "nickname")),
        ({"events": DELETE}, ("events",)),
        ({"memory": {"cue_boost": DELETE}}, ("memory", "cue_boost")),
        ({"stress_dynamics": {"recovery_ratio": "fast"}}, ("stress_dynamics", "recovery_ratio")),
        ({"stress_dynamics": {"recovery_ratio": 1.0}}, ("stress_dynamics", "recovery_ratio")),
        ({"events": {"max_quiet_rounds": 0}}, ("events", "max_quiet_rounds")),
        # event_trigger implements exactly one event per round (design §9.4); other values must not be ignored silently
        ({"events": {"max_events_per_round": 2}}, ("events", "max_events_per_round")),
        ({"engine": {"tick_interval_seconds": -1}}, ("engine", "tick_interval_seconds")),
        ({"crew_order": list(CREW[:5])}, ("crew_order",)),
        ({"stress_dynamics": {"work_inc": {"lu_ye": DELETE}}}, ("stress_dynamics", "work_inc", "lu_ye")),
        ({"affinity": {"trust_profiles": {"captain": {"gain": 5, "loss": -5}}}},
         ("affinity", "trust_profiles", "captain")),
        ({"memory": {"trauma_decay": {"chen_mo": DELETE}}}, ("memory", "trauma_decay", "chen_mo")),
        ({"stress_deltas": {"a_li": DELETE}}, ("stress_deltas", "a_li")),
        ({"characters": {"lu_ye": DELETE}}, ("characters", "lu_ye")),
        ({"characters": {"zhou_shenxing": {"ocean": {"openness": 1.2}}}},
         ("characters", "zhou_shenxing", "ocean", "openness")),
        ({"characters": {"a_li": {"cabin": "habitat"}}}, ("characters", "a_li", "cabin")),
        ({"stress": {"bands": {"high": 20}}}, ("stress", "bands", "high")),
        ({"affinity": {"moods": {"trust": 40}}}, ("affinity", "moods", "trust")),
        ({"captain_style_to_ocean": {"openness": {"weights": {"poll_weight": 0.1}}}},
         ("captain_style_to_ocean", "openness", "weights", "poll_weight")),
        ({"ranges": {"stress": [100, 0]}}, ("ranges", "stress")),
    ],
)
def test_bad_params_raise_config_error(tmp_path, write_params, overrides, key_path):
    path = write_params(tmp_path, overrides)
    err = _error(path)
    assert err.file == str(path)
    assert err.key_path == key_path, err


def test_init_hull_must_lie_in_ranges_hull(tmp_path, write_params):
    path = write_params(tmp_path, {"ranges": {"hull": [0, 90]}})      # init_state hull.health = 100
    assert _error(path).key_path == ("hull", "health")


def test_milestone_constant_has_one_definition():
    from redship_engine import config, rule_engine
    assert rule_engine.M2 is config.M2 and config.M2 in rule_engine.SUPPORTED_MILESTONES


def test_milestone_2_without_m2_files_is_config_error(tmp_path):
    err = _error(milestone=2, tag_catalog_path=tmp_path / "missing_tags.yaml")
    assert err.file == str(tmp_path / "missing_tags.yaml")


def test_unreadable_and_invalid_yaml(tmp_path):
    missing = tmp_path / "nope.yaml"
    assert _error(missing).file == str(missing)
    broken = tmp_path / "broken.yaml"
    broken.write_text("engine: [unclosed", encoding="utf-8")
    assert _error(broken).file == str(broken)


def test_ocean_values_match_doc_c(cfg_m1):
    expected = {
        "zhou_shenxing": (0.30, 0.95, 0.20, 0.45, 0.30),
        "lin_zhiwan": (0.68, 0.82, 0.45, 0.92, 0.78),
        "su_yan": (0.82, 0.78, 0.25, 0.40, 0.66),
        "a_li": (0.75, 0.60, 0.80, 0.78, 0.42),
        "chen_mo": (0.22, 0.90, 0.18, 0.55, 0.35),
        "lu_ye": (0.28, 0.85, 0.35, 0.30, 0.58),
    }
    dims = ("openness", "conscientiousness", "extraversion", "agreeableness", "neuroticism")
    for cid, values in expected.items():
        ocean = cfg_m1.params["characters"][cid]["ocean"]
        assert tuple(ocean[d] for d in dims) == values, cid


def test_character_shorts_and_rooms(cfg_m1):
    chars = cfg_m1.params["characters"]
    assert [chars[c]["short"] for c in CREW] == ["老周", "林知晚", "苏砚", "阿荔", "陈默", "陆野"]
    assert [chars[c]["cabin"] for c in CREW] == [
        "cabin_zhou", "cabin_lin", "cabin_su", "cabin_ali", "cabin_chen", "cabin_lu"]
    # v4.5 舱位：security/armory/dome/nav/galley/washroom 合并或移入外观件，新增 cold_store/gym/briefing/landing_bay
    assert len(cfg_m1.params["world"]["room_ids"]) == 20


def test_init_state_matches_doc_c(cfg_m1):
    init = cfg_m1.init_state
    assert init["round"] == 0 and init["hull"]["health"] == 100
    assert all(init["crew"][c]["stress"] == 0 for c in CREW)
    assert [init["crew"][c]["latent_tension"] for c in CREW] == [15, 12, 18, 8, 10, 20]

    expected_affinity = {
        "zhou_shenxing": {"lin_zhiwan": 50, "su_yan": 42, "a_li": 50, "chen_mo": 72, "lu_ye": 38},
        "lin_zhiwan": {"zhou_shenxing": 55, "su_yan": 60, "a_li": 62, "chen_mo": 52, "lu_ye": 56},
        "su_yan": {"zhou_shenxing": 50, "lin_zhiwan": 58, "a_li": 48, "chen_mo": 46, "lu_ye": 45},
        "a_li": {"zhou_shenxing": 60, "lin_zhiwan": 65, "su_yan": 55, "chen_mo": 50, "lu_ye": 52},
        "chen_mo": {"zhou_shenxing": 75, "lin_zhiwan": 52, "su_yan": 45, "a_li": 46, "lu_ye": 50},
        "lu_ye": {"zhou_shenxing": 48, "lin_zhiwan": 55, "su_yan": 47, "a_li": 50, "chen_mo": 52},
    }
    actual = {src: dict(row) for src, row in init["affinity"].items()}
    assert actual == expected_affinity
    assert sum(len(r) for r in actual.values()) == 30

    proj = init["captain_projection"]
    assert [proj["to_captain"][c] for c in CREW] == [45, 50, 50, 55, 50, 60]
    assert [proj["from_captain"][c] for c in CREW] == [50] * 6

    memories = [(m["holder"], m["tag"], m["weight"], m["trauma"], m["decay_rate"])
                for m in init["initial_memories"]]
    assert memories == [
        ("zhou_shenxing", "AUTHORITY_MISTAKE", 0.85, True, 0.01),
        ("lin_zhiwan", "OVERLOAD_CARE", 0.75, True, 0.02),
        ("su_yan", "ROUTE_GUILT", 0.90, True, 0.01),
        ("su_yan", "HIDDEN_DATACARD", 0.60, False, 0.03),
        ("a_li", "LOST_MENTOR_FARM", 0.70, True, 0.02),
        ("chen_mo", "SUPPLY_COUNTDOWN", 0.80, True, 0.015),
        ("lu_ye", "SEPARATION_LEVER", 0.95, True, 0.005),
        ("lu_ye", "VAULT_SEALED", 0.65, True, 0.02),
    ]
    first = init["initial_memories"][0]
    assert first["summary"] == "过往危机中，船长宏观指令干扰轮机抢修，导致设备轻微永久损耗"
    assert first["emotion_bias"] == "不信任外行干预、抵触强制停工指令"
    assert tuple(first["trigger_tags"]) == ("authority_order", "forced_rest", "repair_interrupt")


@pytest.mark.parametrize(
    "overrides, key_prefix",
    [
        ({"bogus": 1}, ("bogus",)),
        ({"affinity": {"captain": {"zhou_shenxing": 50}}}, ("affinity", "captain")),
        ({"affinity": {"zhou_shenxing": {"zhou_shenxing": 50}}}, ("affinity", "zhou_shenxing")),
        ({"crew": {"chen_mo": {"stress": 120}}}, ("crew", "chen_mo", "stress")),
        ({"crew": {"a_li": {"room_id": "habitat"}}}, ("crew", "a_li", "room_id")),
        ({"captain_projection": {"to_captain": {"lu_ye": DELETE}}},
         ("captain_projection", "to_captain", "lu_ye")),
    ],
)
def test_bad_init_state_raises_config_error(tmp_path, write_init_state, overrides, key_prefix):
    path = write_init_state(tmp_path, overrides)
    err = _error(init_state_path=path)
    assert err.file == str(path)
    assert err.key_path[:len(key_prefix)] == key_prefix, err


def _init_doc_with_memory(tmp_path, mutate):
    import yaml
    from redship_engine.config import DEFAULT_INIT_STATE
    doc = yaml.safe_load(DEFAULT_INIT_STATE.read_text(encoding="utf-8"))
    mutate(doc["initial_memories"])
    path = tmp_path / "init.yaml"
    path.write_text(yaml.safe_dump(doc, allow_unicode=True), encoding="utf-8")
    return path


def test_init_state_duplicate_memory(tmp_path):
    path = _init_doc_with_memory(tmp_path, lambda mems: mems.append(dict(mems[0])))
    assert _error(init_state_path=path).key_path == ("initial_memories", 8, "tag")


def test_init_state_captain_holder(tmp_path):
    def mutate(mems):
        mems[0]["holder"] = "captain"
    path = _init_doc_with_memory(tmp_path, mutate)
    assert _error(init_state_path=path).key_path == ("initial_memories", 0, "holder")


def test_hashrng_is_deterministic_and_unit_interval():
    a = hashrng.u(20260501, 4, "micro")
    assert a == hashrng.u(20260501, 4, "micro")
    assert a != hashrng.u(20260501, 5, "micro")
    assert a != hashrng.u(1, 4, "micro")
    values = [hashrng.u(s, r, p) for s in (0, 1, 20260501) for r in range(50) for p in ("micro", "x")]
    assert all(0.0 <= v < 1.0 for v in values)
