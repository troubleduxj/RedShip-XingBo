"""Command line entry (design §11.4). Exit codes: 0 ok, 1 ConfigError, 2 TickRolledBack.

--run N (M3, be-m3 §5.3) adds LLM narration on top of the same per-round outputs.
--fast-forward / --rounds never load llm.yaml and never build a provider.
"""
from __future__ import annotations

import argparse
import asyncio
import sys
import time
from pathlib import Path

from . import export, rule_engine
from .config import M2, PACKAGE_DIR, ConfigError, load_config
from .state_store import StateStore, TickRolledBack

EXIT_OK = 0
EXIT_CONFIG_ERROR = 1
EXIT_ROLLED_BACK = 2
LLM_PROVIDERS = ("mock", "openai", "deepseek", "custom")
LLM_OPTIONS = ("llm", "model", "base_url", "llm_config", "env_file")
BACKEND_DIR = PACKAGE_DIR.parent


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
    mode.add_argument("--run", type=_positive_int, metavar="N",
                      help="M3 mode: run N rounds with LLM narration (milestone 2)")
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
    llm = p.add_argument_group("LLM narration (--run only)")
    llm.add_argument("--llm", choices=LLM_PROVIDERS, help="override llm.yaml provider")
    llm.add_argument("--model", help="override the provider model")
    llm.add_argument("--base-url", help="override the provider base_url")
    llm.add_argument("--llm-config", help="llm.yaml path")
    llm.add_argument("--env-file", help=".env path (default: llm.yaml dotenv.path under backend/)")
    return p


def _config_error(exc: ConfigError, redact=None) -> int:
    message = f"config error: {exc.file} [{exc.key_path_str}]: {exc.reason}"
    print(redact(message) if redact else message, file=sys.stderr)
    return EXIT_CONFIG_ERROR


def _narrator(args, cfg):
    """(llm_cfg, NarrativeClient) for --run. Raises ConfigError / secrets.MissingApiKey."""
    from .narrative import llm_client, llm_config, providers, secrets   # --run only
    if cfg.milestone != M2:
        raise ConfigError(f"--run needs milestone {M2} (got {cfg.milestone})",
                          file=cfg.paths["params"], key_path=("engine", "milestone"))
    llm_cfg = llm_config.load_llm_config(args.llm_config, cfg, provider=args.llm,
                                         model=args.model, base_url=args.base_url)
    dotenv = llm_cfg.raw["dotenv"]
    if llm_cfg.provider != llm_config.PROVIDER_MOCK and dotenv["enabled"]:
        secrets.load_dotenv(args.env_file if args.env_file else BACKEND_DIR / dotenv["path"])
    provider = providers.build_provider(llm_cfg, cfg, seed=cfg.seed)
    return llm_cfg, llm_client.NarrativeClient(provider, llm_cfg, cfg)


def engine_from_args(args, milestone: int | None = None):
    """(cfg, engine) from the --params / --init-state / --tag-catalog / --events / --seed
    options of args, starting from the initial state. Raises ConfigError. Used by serve."""
    cfg = load_config(args.params, args.init_state, args.tag_catalog, args.events,
                      milestone=milestone, seed=args.seed)
    return cfg, rule_engine.build_engine(cfg, StateStore.from_config(cfg))


def main(argv: list[str] | None = None) -> int:
    argv = list(sys.argv[1:] if argv is None else argv)
    if argv and argv[0] == "serve":
        from .live import cli_serve       # the serve subcommand has its own parser
        return cli_serve.main(argv[1:])
    args = build_parser().parse_args(argv)
    m3 = args.run is not None
    if not m3 and any(getattr(args, name) is not None for name in LLM_OPTIONS):
        if args.fast_forward is not None:
            mode = "--fast-forward"
        else:
            mode = "--rounds" if args.rounds is not None else "normal mode"
        print(f"note: {mode} skips LLM", file=sys.stderr)
    try:
        cfg = load_config(args.params, args.init_state, args.tag_catalog, args.events,
                          milestone=args.milestone, seed=args.seed)
        store = StateStore.load(args.load_state, cfg) if args.load_state else StateStore.from_config(cfg)
        engine = rule_engine.build_engine(cfg, store)
    except ConfigError as exc:
        return _config_error(exc)

    if m3:
        from .narrative import secrets
        try:
            llm_cfg, client = _narrator(args, cfg)
        except ConfigError as exc:
            return _config_error(exc, secrets.redact)
        except secrets.MissingApiKey as exc:
            print(f"config error: missing API key env var {exc.env_name}", file=sys.stderr)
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
        if m3:
            from . import m3_runner
            try:
                exit_code = asyncio.run(m3_runner.run(engine, cfg, llm_cfg, client, args.run,
                                                      out_dir, csv_out, jsonl_out))
            except KeyboardInterrupt:
                print("interrupted", file=sys.stderr)
        else:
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
