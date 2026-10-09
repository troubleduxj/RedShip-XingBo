"""Multi-seed tuning statistics for the M2 pipeline (be-m12b).

Runs the rules engine in-process for every seed (no CSV / JSONL written), then
summarises stress bands, event frequency, tag choices, memory pools, affinity
drift, token triggers and quiet stretches, and checks tuning goals (a)-(d).

Usage (from backend/):
    .\\.venv\\Scripts\\python.exe tools\\tune_stats.py
    .\\.venv\\Scripts\\python.exe tools\\tune_stats.py --rounds 200 --md out\\tune\\stats.md --json out\\tune\\stats.json
    .\\.venv\\Scripts\\python.exe tools\\tune_stats.py --params my_params.yaml --events my_events.yaml

The run is deterministic: same files + same seeds -> identical output.
"""
from __future__ import annotations

import argparse
import json
import math
import sys
import tempfile
from collections import Counter, defaultdict
from pathlib import Path

import yaml

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from redship_engine import rule_engine  # noqa: E402
from redship_engine.config import DEFAULT_PARAMS, KIND_MAJOR, load_config  # noqa: E402
from redship_engine.state_store import StateStore  # noqa: E402

DEFAULT_SEED = 20260501
EXTRA_SEEDS = (1, 7, 42, 123, 2024, 31337, 65535, 99991, 314159)
MAIN_EVENTS = ("EVT_VAULT_DEBATE", "EVT_MOTHERSHIP_SIGNAL", "EVT_SEPARATION_SHADOW")
BUCKET = 100                 # event counts per BUCKET rounds
MEMORY_STEP = 25             # memory pool sample interval (rounds)
EVENTS_PER = 10              # event rate unit (events per EVENTS_PER rounds)

# Goal (b) / (c) / (d) thresholds from the be-m12b brief.
CRITICAL_MAX = 0.15
HIGH_PLUS_RANGE = (0.10, 0.45)
# User decision (be-m2p): lu_ye's high+ above the upper bound is an accepted exception (his
# character baseline). Only that one check is waived for him: his critical share, his high+ lower
# bound and the pinned-at-0/100 shares stay strict. Everyone else (incl. su_yan) is strict.
HIGH_PLUS_USER_ACCEPTED = ("lu_ye",)
PINNED_SHARE_MAX = 0.05      # share of rounds exactly at the stress upper / lower bound
EVENT_RATE_RANGE = (1.5, 4.0)
MAIN_SEED_SHARE = 0.5
# Goal (d), per seed: at least one pair ends above its start and one below, and no pair
# reaches 0 / 100 monotonically (every change in the same direction). No count threshold.
# Reported alongside (not gating): pairs that ever touch 0 / 100 and pairs ending within
# NEAR_BOUND of a bound. With affinity regression every off-initial pair moves back a little each
# round, so these are the stricter view of "slid to the ends".
NEAR_BOUND = 5


# ---------------------------------------------------------------- run

def write_overridden_params(base: str | None, sets: list[str], tmp_dir: Path) -> Path:
    """Copy params.yaml with KEY.PATH=YAML overrides applied (existing keys only)."""
    source = Path(base) if base else DEFAULT_PARAMS
    doc = yaml.safe_load(source.read_text(encoding="utf-8"))
    for item in sets:
        key, _, raw = item.partition("=")
        *parents, leaf = key.split(".")
        node = doc
        for k in parents:
            node = node[k]
        if leaf not in node:
            raise SystemExit(f"--set {key}: unknown key")
        node[leaf] = yaml.safe_load(raw)
    path = tmp_dir / "params.yaml"
    path.write_text(yaml.safe_dump(doc, allow_unicode=True, sort_keys=False), encoding="utf-8")
    return path


def run_seed(cfg_kwargs: dict, seed: int, rounds: int) -> dict:
    cfg = load_config(**cfg_kwargs, milestone=2, seed=seed)
    engine = rule_engine.build_engine(cfg, StateStore.from_config(cfg))
    view0 = engine.view()
    crew_order = list(cfg.params["crew_order"])
    trace = {
        "crew_order": crew_order,
        "stress": {cid: [] for cid in crew_order},
        "token": {cid: [] for cid in crew_order},
        "token_edge": {cid: [] for cid in crew_order},   # engine's derived token_trigger.edge
        "latent": {cid: [view0["crew"][cid]["latent_tension"]] for cid in crew_order},
        "events": [],          # (round, event_id, kind, causal_tag) per fired event
        "suppressed": [],      # (round, event_id)
        "quiet": [],           # True when no event fired
        "memory": [(0, len(view0["memory"]["active"]), len(view0["memory"]["repressed"]))],
        "affinity_start": {f"{s}__{d}": view0["affinity"][s][d]
                           for s in crew_order for d in crew_order if s != d},
        "affinity": defaultdict(list),
    }
    for _ in range(rounds):
        record = engine.tick()
        view = engine.view()
        r = record.round
        for cid in crew_order:
            trace["stress"][cid].append(record.crew[cid]["stress"])
            trace["token"][cid].append(record.crew[cid]["token_trigger"]["triggered"])
            trace["token_edge"][cid].append(record.crew[cid]["token_trigger"]["edge"])
            trace["latent"][cid].append(record.crew[cid]["latent_tension"])
        ev = record.event
        trace["quiet"].append(ev is None)
        if ev is not None:
            trace["events"].append((r, ev["event_id"], ev["kind"], ev["causal_tag"]))
        for s in record.suppressed_events:
            trace["suppressed"].append((r, s["event_id"]))
        if r % MEMORY_STEP == 0:
            trace["memory"].append((r, len(view["memory"]["active"]), len(view["memory"]["repressed"])))
        for s in crew_order:
            for d in crew_order:
                if s != d:
                    trace["affinity"][f"{s}__{d}"].append(view["affinity"][s][d])
    return trace


# ---------------------------------------------------------------- helpers

def percentile(values: list[float], q: float) -> float:
    """Linear-interpolated percentile, q in [0, 1]."""
    xs = sorted(values)
    if not xs:
        return float("nan")
    pos = (len(xs) - 1) * q
    lo, hi = math.floor(pos), math.ceil(pos)
    return xs[lo] + (xs[hi] - xs[lo]) * (pos - lo)


def longest_run(flags: list[bool]) -> int:
    best = cur = 0
    for f in flags:
        cur = cur + 1 if f else 0
        best = max(best, cur)
    return best


def band_of(value: float, bands: list[tuple[str, float]]) -> str:
    name = bands[0][0]
    for b, lo in bands:
        if value >= lo:
            name = b
    return name


def rising_edges(flags: list[bool]) -> int:
    prev, n = False, 0
    for f in flags:
        if f and not prev:
            n += 1
        prev = f
    return n


# ---------------------------------------------------------------- summarise

def summarise(cfg, traces: dict[int, dict], rounds: int) -> dict:
    params = cfg.params
    crew_order = list(params["crew_order"])
    bands = list(params["stress"]["bands"].items())
    s_lo, s_hi = params["ranges"]["stress"]
    a_lo, a_hi = params["ranges"]["affinity"]
    seeds = list(traces)
    n_seeds = len(seeds)
    event_ids = [e.event_id for e in cfg.events]
    kinds = {e.event_id: e.kind for e in cfg.events}

    # stress
    stress = {}
    for cid in crew_order:
        allv = [v for t in traces.values() for v in t["stress"][cid]]
        band_counts = Counter(band_of(v, bands) for v in allv)
        at_max = [v >= s_hi for v in allv]
        at_min = [v <= s_lo for v in allv]
        stress[cid] = {
            "mean": sum(allv) / len(allv),
            "p90": percentile(allv, 0.9),
            "max": max(allv),
            "min": min(allv),
            "bands": {b: band_counts[b] / len(allv) for b, _ in bands},
            "high_plus": sum(band_counts[b] for b, lo in bands if lo >= params["stress"]["bands"]["high"]) / len(allv),
            "share_at_max": sum(at_max) / len(allv),
            "share_at_min": sum(at_min) / len(allv),
            "longest_at_max": max(longest_run([v >= s_hi for v in t["stress"][cid]]) for t in traces.values()),
            "longest_at_min": max(longest_run([v <= s_lo for v in t["stress"][cid]]) for t in traces.values()),
            "latent_start": traces[seeds[0]]["latent"][cid][0],
            "latent_end_mean": sum(t["latent"][cid][-1] for t in traces.values()) / n_seeds,
            "latent_max": max(max(t["latent"][cid]) for t in traces.values()),
        }

    # events
    n_buckets = math.ceil(rounds / BUCKET)
    per_bucket = {eid: [0] * n_buckets for eid in event_ids}
    seeds_hit = {eid: 0 for eid in event_ids}
    first_round = {eid: [] for eid in event_ids}
    suppressed = Counter()
    tags = Counter()
    total_events = 0
    majors = micros = 0
    per_seed_events = {}
    for seed, t in traces.items():
        fired = set()
        for r, eid, kind, tag in t["events"]:
            per_bucket[eid][(r - 1) // BUCKET] += 1
            if eid not in fired:
                first_round[eid].append(r)
            fired.add(eid)
            tags[tag] += 1
            total_events += 1
            if kind == KIND_MAJOR:
                majors += 1
            else:
                micros += 1
        for eid in fired:
            seeds_hit[eid] += 1
        for _, eid in t["suppressed"]:
            suppressed[eid] += 1
        per_seed_events[seed] = len(t["events"])
    rate = total_events / (n_seeds * rounds) * EVENTS_PER
    quiet_longest = {seed: longest_run(t["quiet"]) for seed, t in traces.items()}

    # memory
    memory_rows = defaultdict(lambda: [0, 0])
    for t in traces.values():
        for r, act, rep in t["memory"]:
            memory_rows[r][0] += act
            memory_rows[r][1] += rep
    memory = [{"round": r, "active": a / n_seeds, "repressed": p / n_seeds,
               "active_ratio": a / (a + p) if a + p else 0.0}
              for r, (a, p) in sorted(memory_rows.items())]

    # affinity
    pairs = list(next(iter(traces.values()))["affinity_start"])
    affinity = {}
    per_seed_aff = {}
    for seed, t in traces.items():
        up = down = at_bound = mono_to_bound = static = two_way = ever_at_bound = near_bound = 0
        mono_pairs = []
        for p in pairs:
            start, series = t["affinity_start"][p], t["affinity"][p]
            end = series[-1]
            up += end > start
            down += end < start
            ever_at_bound += any(v <= a_lo or v >= a_hi for v in series)
            near_bound += end <= a_lo + NEAR_BOUND or end >= a_hi - NEAR_BOUND
            full = [start, *series]
            diffs = [b - a for a, b in zip(full, full[1:]) if b != a]
            static += not diffs
            two_way += any(d > 0 for d in diffs) and any(d < 0 for d in diffs)
            if end <= a_lo or end >= a_hi:
                at_bound += 1
                if all(d > 0 for d in diffs) or all(d < 0 for d in diffs):
                    mono_to_bound += 1
                    mono_pairs.append(p)
        per_seed_aff[seed] = {"up": up, "down": down, "at_bound": at_bound, "monotonic_to_bound": mono_to_bound,
                              "static": static, "two_way": two_way, "ever_at_bound": ever_at_bound,
                              "near_bound_end": near_bound, "monotonic_pairs": mono_pairs}
    for p in pairs:
        start = traces[seeds[0]]["affinity_start"][p]
        ends = [t["affinity"][p][-1] for t in traces.values()]
        drift = max(abs(v - start) for t in traces.values() for v in t["affinity"][p])
        affinity[p] = {"start": start, "end_mean": sum(ends) / len(ends), "end_min": min(ends),
                       "end_max": max(ends), "max_drift": drift}

    # tokens
    tokens = {cid: {"rounds_triggered": sum(sum(t["token"][cid]) for t in traces.values()) / n_seeds,
                    "share": sum(sum(t["token"][cid]) for t in traces.values()) / (n_seeds * rounds),
                    "onsets": sum(rising_edges(t["token"][cid]) for t in traces.values()) / n_seeds,
                    "edges": sum(sum(t["token_edge"][cid]) for t in traces.values()) / n_seeds}
              for cid in crew_order}

    max_quiet = params["events"]["max_quiet_rounds"]
    goals = {}
    never = [eid for eid in event_ids if seeds_hit[eid] == 0]
    main_ok = {eid: seeds_hit.get(eid, 0) for eid in MAIN_EVENTS}
    goals["a"] = {
        "pass": not never and all(v >= MAIN_SEED_SHARE * n_seeds for v in main_ok.values()),
        "never_fired": never, "main_event_seeds": main_ok,
    }
    b_fail, b_accepted = [], []
    for cid, s in stress.items():
        lo, hi = HIGH_PLUS_RANGE
        if s["bands"]["critical"] >= CRITICAL_MAX:
            b_fail.append(f"{cid} critical {s['bands']['critical']:.1%}")
        if s["high_plus"] > hi and cid in HIGH_PLUS_USER_ACCEPTED:
            b_accepted.append(f"{cid} high+ {s['high_plus']:.1%}")
        elif s["high_plus"] < lo or s["high_plus"] > hi:
            b_fail.append(f"{cid} high+ {s['high_plus']:.1%}")
        if s["share_at_max"] > PINNED_SHARE_MAX:
            b_fail.append(f"{cid} at max {s['share_at_max']:.1%}")
        if s["share_at_min"] > PINNED_SHARE_MAX:
            b_fail.append(f"{cid} at min {s['share_at_min']:.1%}")
    goals["b"] = {"pass": not b_fail, "failures": b_fail, "user_accepted": b_accepted}
    worst_quiet = max(quiet_longest.values())
    goals["c"] = {"pass": EVENT_RATE_RANGE[0] <= rate <= EVENT_RATE_RANGE[1] and worst_quiet <= max_quiet + 1,
                  "events_per_10": rate, "longest_quiet": worst_quiet, "limit": max_quiet + 1}
    d_fail = []
    for seed, v in per_seed_aff.items():
        if v["up"] == 0 or v["down"] == 0:
            d_fail.append(f"seed {seed}: up {v['up']} / down {v['down']}")
        if v["monotonic_to_bound"]:
            d_fail.append(f"seed {seed}: monotonic to 0/100 "
                          + ", ".join(p.replace("__", "→") for p in v["monotonic_pairs"]))
    goals["d"] = {"pass": not d_fail, "failures": d_fail,
                  "seeds_with_monotonic_to_bound": sum(1 for v in per_seed_aff.values() if v["monotonic_to_bound"])}

    return {
        "rounds": rounds, "seeds": seeds, "stress": stress,
        "events": {"per_bucket": per_bucket, "seeds_hit": seeds_hit, "kinds": kinds,
                   "first_round_median": {e: (percentile(v, 0.5) if v else None) for e, v in first_round.items()},
                   "suppressed": dict(suppressed), "total": total_events, "major": majors, "micro": micros,
                   "per_seed": per_seed_events, "events_per_10": rate, "longest_quiet": quiet_longest},
        "tags": dict(tags.most_common()),
        "memory": memory, "affinity": affinity, "affinity_per_seed": per_seed_aff,
        "tokens": tokens, "goals": goals,
    }


# ---------------------------------------------------------------- markdown

BRIEF_SECTIONS = ("### 压力", "### 事件", "### 目标")


def brief(md: str) -> str:
    """Only the stress, event and goal sections (for quick tuning iterations)."""
    keep, out = False, []
    for line in md.splitlines():
        if line.startswith("### "):
            keep = line.startswith(BRIEF_SECTIONS)
        if keep:
            out.append(line)
    return "\n".join(out) + "\n"


def to_markdown(s: dict) -> str:
    pct = lambda x: f"{x * 100:.1f}%"   # noqa: E731
    out = [f"seeds: {', '.join(map(str, s['seeds']))}；每个种子 {s['rounds']} 回合", ""]

    out += ["### 压力（全部种子 × 回合合并）", "",
            "| 船员 | 均值 | p90 | 最大 | calm | elevated | high | critical | ≥60 | =100 占比 / 最长 | =0 占比 / 最长 "
            "| latent 起点 → 终点均值（最大） |",
            "|---|---|---|---|---|---|---|---|---|---|---|---|"]
    for cid, v in s["stress"].items():
        b = v["bands"]
        out.append(f"| {cid} | {v['mean']:.1f} | {v['p90']:.1f} | {v['max']:.1f} | {pct(b['calm'])} | "
                   f"{pct(b['elevated'])} | {pct(b['high'])} | {pct(b['critical'])} | {pct(v['high_plus'])} | "
                   f"{pct(v['share_at_max'])} / {v['longest_at_max']} | {pct(v['share_at_min'])} / {v['longest_at_min']} "
                   f"| {v['latent_start']:.0f} → {v['latent_end_mean']:.1f}（{v['latent_max']:.1f}） |")

    ev = s["events"]
    n_b = len(next(iter(ev["per_bucket"].values())))
    heads = " | ".join(f"{i * BUCKET + 1}–{(i + 1) * BUCKET}" for i in range(n_b))
    out += ["", f"### 事件触发次数（{len(s['seeds'])} 个种子合计，按 {BUCKET} 回合分段）", "",
            f"| 事件 | kind | {heads} | 合计 | 命中种子数 | 首次触发回合中位数 | 被合并次数 |",
            "|---|---|" + "---|" * n_b + "---|---|---|---|"]
    for eid, counts in ev["per_bucket"].items():
        first = ev["first_round_median"][eid]
        out.append(f"| {eid} | {ev['kinds'][eid]} | " + " | ".join(map(str, counts))
                   + f" | {sum(counts)} | {ev['seeds_hit'][eid]} | {'—' if first is None else f'{first:.0f}'} | "
                   + f"{ev['suppressed'].get(eid, 0)} |")
    out += ["", f"合计 {ev['total']} 次（major {ev['major']}、micro {ev['micro']}），"
                f"平均每 {EVENTS_PER} 回合 {ev['events_per_10']:.2f} 个；"
                f"连续无事件最长 {max(ev['longest_quiet'].values())} 回合。"]

    out += ["", "### causal_tag 被选次数", "", "| tag | 次数 | 占比 |", "|---|---|---|"]
    total = sum(s["tags"].values())
    for tag, n in s["tags"].items():
        out.append(f"| {tag} | {n} | {pct(n / total)} |")

    out += ["", "### 记忆池（种子平均）", "", "| 回合 | active | repressed | active 占比 |", "|---|---|---|---|"]
    for row in s["memory"]:
        out.append(f"| {row['round']} | {row['active']:.1f} | {row['repressed']:.1f} | {pct(row['active_ratio'])} |")

    out += ["", "### 亲和（起点 / 终点 / 最大漂移）", "",
            "| 有向对 | 起点 | 终点均值 | 终点范围 | 最大漂移 |", "|---|---|---|---|---|"]
    for p, v in s["affinity"].items():
        out.append(f"| {p.replace('__', '→')} | {v['start']:.0f} | {v['end_mean']:.1f} | "
                   f"{v['end_min']:.0f}–{v['end_max']:.0f} | {v['max_drift']:.0f} |")
    out += ["", f"| 种子 | 上升对数 | 下降对数 | 从不变化 | 有升有降（单对） | 终点在 0/100 | 单调到端点 "
                f"| 曾到 0/100 | 终点距端点 ≤ {NEAR_BOUND} | 单调到端点的对 |",
            "|---|---|---|---|---|---|---|---|---|---|"]
    for seed, v in s["affinity_per_seed"].items():
        mono = ", ".join(p.replace("__", "→") for p in v["monotonic_pairs"]) or "—"
        out.append(f"| {seed} | {v['up']} | {v['down']} | {v['static']} | {v['two_way']} | {v['at_bound']} | "
                   f"{v['monotonic_to_bound']} | {v['ever_at_bound']} | {v['near_bound_end']} | {mono} |")

    out += ["", "### 信物触发（token_trigger，种子平均）", "",
            "| 船员 | 触发回合数 | 占比 | 由否转是（含第 1 回合） | edge 标记次数 |", "|---|---|---|---|---|"]
    for cid, v in s["tokens"].items():
        out.append(f"| {cid} | {v['rounds_triggered']:.1f} | {pct(v['share'])} | {v['onsets']:.1f} | "
                   f"{v['edges']:.1f} |")

    g = s["goals"]
    out += ["", "### 目标判定", "",
            f"- (a) {'达成' if g['a']['pass'] else '未达成'}：未触发 {g['a']['never_fired'] or '无'}；"
            f"主线事件命中种子数 {g['a']['main_event_seeds']}",
            f"- (b) {'达成' if g['b']['pass'] else '未达成'}："
            f"{'; '.join(g['b']['failures']) or '其余检查全部在区间内'}"
            + (f"；用户已认可的例外：{'; '.join(g['b']['user_accepted'])}（high 以上超 45% 上限，不计失败）"
               if g['b']['user_accepted'] else ""),
            f"- (c) {'达成' if g['c']['pass'] else '未达成'}：每 10 回合 {g['c']['events_per_10']:.2f} 个；"
            f"最长无事件 {g['c']['longest_quiet']}（上限 {g['c']['limit']}）",
            f"- (d) {'达成' if g['d']['pass'] else '未达成'}："
            f"{'; '.join(g['d']['failures']) or '每个种子都有升有降，且没有亲和对单调走到 0/100'}"]
    return "\n".join(out) + "\n"


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("--rounds", type=int, default=200)
    p.add_argument("--seeds", type=int, nargs="+", default=[DEFAULT_SEED, *EXTRA_SEEDS])
    p.add_argument("--params")
    p.add_argument("--init-state")
    p.add_argument("--tag-catalog")
    p.add_argument("--events")
    p.add_argument("--set", action="append", default=[], metavar="KEY.PATH=YAML",
                   help="override one params value for this run, e.g. events.cooldown_rounds.major=12")
    p.add_argument("--json", help="write the full summary as JSON")
    p.add_argument("--md", help="write markdown tables")
    p.add_argument("--brief", action="store_true", help="print only stress / event / goal sections")
    args = p.parse_args(argv)

    cfg_kwargs = {"params_path": args.params, "init_state_path": args.init_state,
                  "tag_catalog_path": args.tag_catalog, "events_path": args.events}
    tmp_dir = None
    if args.set:
        tmp_dir = tempfile.TemporaryDirectory(prefix="tune_stats_")
        cfg_kwargs["params_path"] = write_overridden_params(args.params, args.set, Path(tmp_dir.name))
    traces = {seed: run_seed(cfg_kwargs, seed, args.rounds) for seed in args.seeds}
    cfg = load_config(**cfg_kwargs, milestone=2)
    summary = summarise(cfg, traces, args.rounds)
    md = to_markdown(summary)
    if args.md:
        Path(args.md).parent.mkdir(parents=True, exist_ok=True)
        Path(args.md).write_text(md, encoding="utf-8")
    if args.json:
        Path(args.json).parent.mkdir(parents=True, exist_ok=True)
        Path(args.json).write_text(json.dumps(summary, ensure_ascii=False, indent=1), encoding="utf-8")
    if tmp_dir is not None:
        tmp_dir.cleanup()
    sys.stdout.reconfigure(encoding="utf-8")
    print(brief(md) if args.brief else md)
    return 0 if all(g["pass"] for g in summary["goals"].values()) else 3


if __name__ == "__main__":
    sys.exit(main())
