"""VoteBox and fusion (P5 plan §3.5)."""
import pytest

from redship_engine.config import thaw
from redship_engine.live import votes
from redship_engine.live.votes import VoteBox, fuse

W = {"poll": 0.7, "preset": 0.3}


def _box(options=(("A", True), ("B", True), ("C", False))):
    box = VoteBox()
    box.open("EVT_X", options)
    return box


def test_first_vote_per_user_counts():
    box = _box()
    assert box.submit("sim-1", "EVT_X", "A").accepted
    dup = box.submit("sim-1", "EVT_X", "B")
    assert (dup.accepted, dup.reason) == (False, "duplicate")
    assert box.counts() == {"A": 1, "B": 0, "C": 0} and box.valid == 1


@pytest.mark.parametrize("user, event, option, reason", [
    ("sim-2", "EVT_Y", "A", "unknown_event"),
    ("sim-2", "EVT_X", "C", "invalid_option"),      # disabled
    ("sim-2", "EVT_X", "E", "invalid_option"),      # unknown
    ("bad user", "EVT_X", "A", "invalid_user"),
    ("x" * 65, "EVT_X", "A", "invalid_user"),
    ("", "EVT_X", "A", "invalid_user"),
])
def test_rejected_votes(user, event, option, reason):
    box = _box()
    ack = box.submit(user, event, option)
    assert (ack.accepted, ack.reason) == (False, reason)
    assert box.valid == 0


@pytest.mark.parametrize("user", ["sim-12", "manual-3", "dm:platform.user_9", "a" * 64])
def test_user_id_format_accepted(user):
    assert _box().submit(user, "EVT_X", "A").accepted


def test_closed_window():
    box = _box()
    box.close()
    assert box.submit("sim-1", "EVT_X", "A").reason == "closed"
    assert VoteBox().submit("sim-1", "EVT_X", "A").reason == "unknown_event"


def test_reopen_resets():
    box = _box()
    box.submit("sim-1", "EVT_X", "A")
    box.open("EVT_Z", (("A", True), ("B", True)))
    assert box.valid == 0 and box.submit("sim-1", "EVT_Z", "A").accepted


def test_too_few_votes_fall_back():
    out = fuse({"A": 2}, {"A": 1.0, "B": 2.0}, ("A", "B"), "weighted", W, 3)
    assert out.option_id is None and out.source == "auto_agent_fallback"
    assert out.breakdown["valid"] == 2 and out.breakdown["min_valid"] == 3


def test_plan_example_auto_preference_flips_result():
    out = fuse({"A": 6, "B": 4}, {"A": 1.0, "B": 5.0}, ("A", "B"), "weighted", W, 3)
    per = out.breakdown["per_option"]
    assert per["A"]["fused"] == pytest.approx(0.42) and per["B"]["fused"] == pytest.approx(0.58)
    assert (out.option_id, out.source) == ("B", "vote")
    assert thaw(out.breakdown)["weights"] == {"poll": 0.7, "preset": 0.3}


@pytest.mark.parametrize("counts, scores, enabled, expected", [
    ({"A": 9, "B": 1}, {"A": 0.0, "B": 9.0}, ("A", "B"), "A"),           # 0.63 vs 0.37
    ({"A": 3, "B": 3}, {"A": 2.0, "B": 2.0}, ("A", "B"), "A"),           # max = min: pref 1, alphabetical
    ({"A": 2, "B": 4, "C": 0}, {"A": 2.0, "B": 2.0, "C": 2.0}, ("A", "B", "C"), "B"),
    ({"A": 5, "B": 5}, {"A": 1.0, "B": 3.0}, ("A", "B"), "B"),           # tie on votes, auto score decides
    ({"A": 4, "B": 0, "C": 99}, {"A": 1.0, "B": 2.0, "C": 50.0}, ("A", "B"), "A"),   # C disabled: ignored
])
def test_weighted_cases(counts, scores, enabled, expected):
    assert fuse(counts, scores, enabled, "weighted", W, 3).option_id == expected


def test_weighted_tie_breaks_by_votes_then_score_then_id():
    # fused equal (0.5): A share 1 pref 0 with weights 0.5/0.5, B share 0 pref 1 -> votes decide.
    half = {"poll": 1, "preset": 1}
    assert fuse({"A": 3, "B": 0}, {"A": 0.0, "B": 1.0}, ("A", "B"), "weighted", half, 3).option_id == "A"
    # all equal -> option id
    assert fuse({"A": 2, "B": 2}, {"A": 1.0, "B": 1.0}, ("B", "A"), "weighted", W, 3).option_id == "A"


def test_weights_are_normalized():
    out = fuse({"A": 6, "B": 4}, {"A": 1.0, "B": 5.0}, ("A", "B"), "weighted", {"poll": 7, "preset": 3}, 3)
    assert out.option_id == "B" and out.breakdown["weights"]["poll"] == 0.7


@pytest.mark.parametrize("counts, scores, expected", [
    ({"A": 6, "B": 4}, {"A": 1.0, "B": 5.0}, "A"),
    ({"A": 4, "B": 4}, {"A": 1.0, "B": 5.0}, "B"),
    ({"A": 4, "B": 4}, {"A": 5.0, "B": 5.0}, "A"),
])
def test_majority(counts, scores, expected):
    out = fuse(counts, scores, ("A", "B"), "majority", W, 3)
    assert out.option_id == expected and out.breakdown["rule"] == "majority"


def test_unknown_rule():
    with pytest.raises(ValueError):
        fuse({}, {}, ("A",), "dictator", W, 3)


def test_no_vote_outcome():
    out = votes.no_vote()
    assert out.option_id is None and out.source == "auto_agent"
