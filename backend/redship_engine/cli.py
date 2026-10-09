"""Command line entry (design §11.4). Exit codes: 0 ok, 1 ConfigError, 2 TickRolledBack."""
from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path

from . import export, rule_engine
from .config import ConfigError, load_config
from .state_store import StateStore, TickRolledBack

EXIT_OK = 0
EXIT_CONFIG_ERROR = 1
EXIT_ROLLED_BACK = 2


def _positive_int(text: str) -> int:
    value = int(text)
    if value < 1:
        raise argparse.ArgumentTypeError("must be >= 1")
    return value


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="python -m redship_engine",
                                description="红船·星泊 rules engine")
    mode = p.add_mutually_exclusive_group()
    mode.add_argument("--fast-forward", type=_positive_int, metavar="N",
                      help="simulation mode: run N rounds without sleeping")
    mode.add_argument("--rounds", type=_positive_int, metavar="N",
                      help="normal mode round limit (default: run until Ctrl+C)")
    p.add_argument("--milestone", type=int, choices=rule_engine.SUPPORTED_MILESTONES,
                   help="override engine.milestone")
    p.add_argument("--seed", type=int, help="override engine.seed")
    p.add_argument("--out-dir", default="out", help="output directory (default: out)")
    p.add_argument("--params", help="params.yaml path")
    p.add_argument("--init-state", help="init_state.yaml path")
    p.add_argument("--tag-catalog", help="tag_catalog.yaml path")
    p.add_argument("--events", help="events.yaml path")
    p.add_argument("--load-state", help="continue from a saved state JSON")
    p.add_argument("--save-state", help="save the final state JSON")
    return p


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    try:
        cfg = load_config(args.params, args.init_state, args.tag_catalog, args.events,
                          milestone=args.milestone, seed=args.seed)
        store = StateStore.load(args.load_state, cfg) if args.load_state else StateStore.from_config(cfg)
        engine = rule_engine.build_engine(cfg, store)
    except ConfigError as exc:
        print(f"config error: {exc.file} [{exc.key_path_str}]: {exc.reason}", file=sys.stderr)
        return EXIT_CONFIG_ERROR

    exp = cfg.params["export"]
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    fast = args.fast_forward is not None
    limit = args.fast_forward if fast else args.rounds
    interval = cfg.params["engine"]["tick_interval_seconds"]
    exit_code = EXIT_OK

    with export.CsvWriter(out_dir / exp["csv_filename"], cfg.params["crew_order"]) as csv_out, \
            export.JsonlWriter(out_dir / exp["jsonl_filename"]) as jsonl_out:
        done = 0
        try:
            while limit is None or done < limit:
                try:
                    record = engine.tick()
                except TickRolledBack as exc:
                    jsonl_out.write_rollback(exc.round, exc.cause)
                    print(f"rolled back: {exc}", file=sys.stderr)
                    exit_code = EXIT_ROLLED_BACK
                    break
                csv_out.write_row(export.csv_row(record, engine.view(), cfg))
                jsonl_out.write(record)
                print(export.console_line(record, cfg), flush=True)
                done += 1
                if not fast and (limit is None or done < limit):
                    time.sleep(interval)
        except KeyboardInterrupt:
            print("interrupted", file=sys.stderr)

    if args.save_state:
        engine.save(args.save_state)
    return exit_code
