"""Ship time and location intents (P5 plan §3.4) + serve.yaml / room_access.json loading."""
from types import SimpleNamespace

import pytest
import yaml

from redship_engine import rule_engine
from redship_engine.config import ConfigError, load_config
from redship_engine.live import schedule, serve_config
from redship_engine.live.schedule import plan_intents, ship_time
from redship_engine.state_store import StateStore
from tests.conftest import deep_merge

ROUNDS = 300
PER_DAY = 96


@pytest.fixture(scope="module")
def cfg():
    return load_config(milestone=2)


@pytest.fixture(scope="module")
def scfg(cfg):
    return serve_config.load_serve_config(None, cfg, environ={})


@pytest.fixture(scope="module")
def views(cfg):
    """Committed views of a plain run (round 0 .. ROUNDS - 1)."""
    engine = rule_engine.build_engine(cfg, StateStore.from_config(cfg))
    out = [engine.view()]
    for _ in range(ROUNDS - 1):
        engine.tick()
        out.append(engine.view())
    return out


def _calm(cfg, stress=0.0):
    return {"crew": {cid: {"stress": stress} for cid in cfg.params["crew_order"]}}


def _ids(cfg):
    by_short = {c["short"]: cid for cid, c in cfg.params["characters"].items()}
    return SimpleNamespace(zhou=by_short["老周"], lu=by_short["陆野"], su=by_short["苏砚"],
                           chen=by_short["陈默"], lin=by_short["林知晚"], ali=by_short["阿荔"])


def _round_at(day, hhmm):
    h, m = map(int, hhmm.split(":"))
    return (day - 1) * PER_DAY + ((h * 60 + m - 6 * 60) % 1440) // 15 + 1


# ---------------------------------------------------------------- ship time

@pytest.mark.parametrize("round_no, expected", [
    (1, (1, "06:00")), (2, (1, "06:15")), (4, (1, "06:45")), (72, (1, "23:45")),
    (73, (2, "00:00")), (96, (2, "05:45")), (97, (2, "06:00")),
])
def test_ship_time(scfg, round_no, expected):
    assert ship_time(round_no, scfg) == expected


# ---------------------------------------------------------------- base schedule

@pytest.mark.parametrize("hhmm, intent", [
    ("06:00", "meal"), ("07:00", "work"), ("11:45", "work"), ("12:00", "meal"), ("13:00", "work"),
    ("18:00", "meal"), ("19:30", "rest"), ("22:30", "sleep"), ("03:00", "sleep"),
])
def test_schedule_blocks(cfg, scfg, hhmm, intent):
    day = 2 if hhmm < "06:00" else 1
    round_no = _round_at(day, hhmm)
    assert ship_time(round_no, scfg)[1] == hhmm
    ids = _ids(cfg)
    watcher = schedule.night_watcher(round_no, scfg)
    plan = plan_intents(_calm(cfg), round_no, None, (), scfg, cfg)
    for cid, it in plan.items():
        if intent == "sleep" and cid == watcher:
            continue
        assert it.intent == intent and it.reason == "schedule"
        entry = scfg.raw["schedule"]["crew"][cid]
        if intent == "meal":
            assert it.room == "mess"
        elif intent == "work":
            assert it.room in entry["work_rooms"]
        elif intent == "rest":
            assert it.room in entry["rest_rooms"]
        else:
            assert it.room == entry["cabin"]
    assert ids.zhou in plan


def test_work_room_is_stable_within_a_block(cfg, scfg):
    block = scfg.raw["schedule"]["work_block_rounds"]
    start = _round_at(1, "08:00") // block * block
    rooms = {plan_intents(_calm(cfg), r, None, (), scfg, cfg)[_ids(cfg).zhou].room for r in range(start, start + block)}
    assert len(rooms) == 1


def test_night_watch_rotates_daily(cfg, scfg):
    roster = scfg.raw["schedule"]["night_watch"]["roster"]
    watchers = []
    for day in range(1, 6):
        late = _round_at(day, "23:00")
        early = _round_at(day, "03:00")          # same shift after midnight (helper days start at 06:00)
        assert ship_time(early, scfg) == (day + 1, "03:00")
        w = schedule.night_watcher(late, scfg)
        assert schedule.night_watcher(early, scfg) == w
        it = plan_intents(_calm(cfg), late, None, (), scfg, cfg)[w]
        assert (it.intent, it.reason, it.room) == ("duty", "duty", scfg.raw["schedule"]["crew"][w]["duty_room"])
        watchers.append(w)
    assert watchers == [roster[i % len(roster)] for i in range(5)]


# ---------------------------------------------------------------- stress

def test_critical_crew_leave_work_for_cabin(cfg, scfg):
    ids = _ids(cfg)
    view = _calm(cfg)
    view["crew"][ids.zhou]["stress"] = 90.0
    it = plan_intents(view, _round_at(1, "09:00"), None, (), scfg, cfg)[ids.zhou]
    assert (it.intent, it.room, it.reason) == ("rest", "cabin_zhou", "stress")


def test_high_crew_rest_alone(cfg, scfg):
    ids = _ids(cfg)
    view = _calm(cfg)
    view["crew"][ids.ali]["stress"] = 65.0
    it = plan_intents(view, _round_at(1, "20:00"), None, (), scfg, cfg)[ids.ali]
    assert (it.intent, it.room, it.reason) == ("rest", "cabin_ali", "stress")
    # meal and sleep are not changed by stress
    meal = plan_intents(_calm(cfg, 95.0), _round_at(1, "12:15"), None, (), scfg, cfg)[ids.ali]
    assert meal.intent == "meal" and meal.room == "mess"


# ---------------------------------------------------------------- events and access

def _event(location, actors):
    return SimpleNamespace(location=location, actors=tuple(actors))


def test_event_actors_go_to_event_room(cfg, scfg):
    ids = _ids(cfg)
    ev = _event("engine_control", [ids.zhou, ids.lin])
    plan = plan_intents(_calm(cfg), _round_at(1, "12:30"), ev, (), scfg, cfg)
    assert (plan[ids.zhou].intent, plan[ids.zhou].room) == ("event", "engine_control")
    assert plan[ids.lin].room == "engine_control" and plan[ids.lin].reason == "event"
    assert plan[ids.su].intent == "meal"


def test_lingering_event_and_current_event_wins(cfg, scfg):
    ids = _ids(cfg)
    old = _event("medbay", [ids.lin, ids.ali])
    new = _event("hydro", [ids.ali])
    plan = plan_intents(_calm(cfg), _round_at(1, "09:00"), new, (old,), scfg, cfg)
    assert plan[ids.lin].room == "medbay" and plan[ids.ali].room == "hydro"


def test_sealed_event_fallback(cfg, scfg):
    ids = _ids(cfg)
    ev = _event("vault", [ids.lu, ids.zhou])
    plan = plan_intents(_calm(cfg), _round_at(1, "09:00"), ev, (), scfg, cfg)
    assert plan[ids.lu].room == "briefing" and plan[ids.lu].reason == "fallback:vault"
    assert plan[ids.zhou].room == "briefing" and plan[ids.zhou].reason == "fallback:vault"


@pytest.mark.parametrize("location, fallback", [("vault", "briefing"), ("escape_bay", "logistics"), ("landing_bay", "logistics"),
                                                ("cabin_lu", "mess")])
def test_sealed_and_private_event_rooms_fall_back(cfg, scfg, location, fallback):
    ids = _ids(cfg)
    plan = plan_intents(_calm(cfg), 5, _event(location, [ids.ali]), (), scfg, cfg)
    assert plan[ids.ali].room == fallback and plan[ids.ali].reason == f"fallback:{location}"


@pytest.mark.parametrize("seed", [1, 20260501, 777])
def test_no_access_violation_over_300_rounds(cfg, scfg, views, seed):
    seeded = load_config(milestone=2, seed=seed)
    events = [ev for ev in cfg.events]
    access = scfg.room_access
    for round_no, view in enumerate(views, start=1):
        ev = events[round_no % len(events)] if round_no % 3 == 0 else None
        linger = (events[(round_no - 1) % len(events)],) if round_no % 3 == 1 else ()
        plan = plan_intents(view, round_no, ev, linger, scfg, seeded)
        for cid, it in plan.items():
            assert serve_config.can_enter(cid, it.room, access), (round_no, cid, it)
            assert it.intent in cfg.params["world"]["activity_intents"]


def test_deterministic(cfg, scfg, views):
    for round_no in (1, 50, 199):
        a = plan_intents(views[round_no], round_no, None, (), scfg, cfg)
        b = plan_intents(views[round_no], round_no, None, (), scfg, cfg)
        assert dict(a) == dict(b)


# ---------------------------------------------------------------- loading

def _write(tmp_path, overrides, name="serve.yaml"):
    base = yaml.safe_load(serve_config.DEFAULT_SERVE_CONFIG.read_text(encoding="utf-8"))
    path = tmp_path / name
    path.write_text(yaml.safe_dump(deep_merge(base, overrides), allow_unicode=True, sort_keys=False),
                    encoding="utf-8")
    return path


def test_defaults(cfg, scfg):
    assert scfg.tick_seconds == cfg.params["engine"]["tick_interval_seconds"]
    assert scfg.time_scale == 1.0 and scfg.token is None
    assert scfg.raw["server"]["host"] == "127.0.0.1" and scfg.raw["server"]["max_message_bytes"] == 4096


def test_token_from_env_is_never_shown(cfg):
    token = "ws-token-value-123"
    loaded = serve_config.load_serve_config(None, cfg, environ={"REDSHIP_WS_TOKEN": token})
    assert loaded.token == token and loaded.token_required
    assert token not in repr(loaded) and token not in str(loaded)
    assert serve_config.load_serve_config(None, cfg, environ={"REDSHIP_WS_TOKEN": "  "}).token is None


def test_overrides(cfg):
    loaded = serve_config.load_serve_config(None, cfg, environ={},
                                            overrides={"clock": {"tick_seconds": 5, "time_scale": 2}})
    assert (loaded.tick_seconds, loaded.time_scale) == (5.0, 2.0)
    with pytest.raises(ConfigError):
        serve_config.load_serve_config(None, cfg, environ={}, overrides={"clock": {"time_scale": 50}})


@pytest.mark.parametrize("overrides, key_part", [
    ({"schedule": {"blocks": [{"from": "06:00", "to": "07:00", "intent": "meal", "room": "mess"}]}}, "blocks"),
    ({"schedule": {"crew": {"zhou_shenxing": {"cabin": "cabin_lu"}}}}, "cabin"),
    ({"schedule": {"crew": {"chen_mo": {"work_rooms": ["armory"]}}}}, "work_rooms"),
    ({"schedule": {"event": {"fallback_default": "vault"}}}, "fallback_default"),
    ({"schedule": {"stress_rules": [{"tier": "panic", "intents": ["work"], "to_intent": "rest",
                                     "to_room": "cabin"}]}}, "tier"),
    ({"schedule": {"night_watch": {"roster": ["captain"]}}}, "roster"),
    ({"server": {"bogus": 1}}, "bogus"),
    ({"auth": {"token": "abc"}}, "token"),
], ids=["gap", "foreign-cabin", "restricted-work", "sealed-fallback", "tier", "roster", "extra-key", "secret"])
def test_bad_serve_yaml(cfg, tmp_path, overrides, key_part):
    with pytest.raises(ConfigError) as info:
        serve_config.load_serve_config(_write(tmp_path, overrides), cfg, environ={})
    assert key_part in info.value.key_path_str


def test_overlap_is_rejected(cfg, tmp_path):
    base = yaml.safe_load(serve_config.DEFAULT_SERVE_CONFIG.read_text(encoding="utf-8"))
    blocks = base["schedule"]["blocks"] + [{"from": "10:00", "to": "11:00", "intent": "rest", "room": None}]
    with pytest.raises(ConfigError) as info:
        serve_config.load_serve_config(_write(tmp_path, {"schedule": {"blocks": blocks}}), cfg, environ={})
    assert "overlap" in info.value.reason


def test_room_access_matches_frontend_rule(cfg, scfg):
    access = scfg.room_access
    ids = _ids(cfg)
    assert not serve_config.can_enter(ids.lu, "vault", access)
    assert serve_config.can_enter(ids.lu, "briefing", access)
    assert serve_config.can_enter(ids.zhou, "briefing", access)
    assert serve_config.can_enter(ids.zhou, "cabin_zhou", access)
    assert not serve_config.can_enter(ids.zhou, "cabin_lu", access)
    assert serve_config.can_enter(ids.chen, "mess", access)
    assert serve_config.can_enter(ids.chen, "cold_store", access)
    owners = {room: cid for room, cid in access["private"].items()}
    assert {c["cabin"]: cid for cid, c in cfg.params["characters"].items()} == owners


def test_bad_room_access(cfg, tmp_path):
    path = tmp_path / "room_access.json"
    path.write_text('{"sealed": ["moon"], "private": {}, "restricted": {}}', encoding="utf-8")
    with pytest.raises(ConfigError):
        serve_config.load_serve_config(None, cfg, room_access_path=path, environ={})
