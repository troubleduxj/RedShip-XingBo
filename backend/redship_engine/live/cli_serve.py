"""`python -m redship_engine serve`: the live WebSocket service (P5 plan §5, D9).

cli.main hands argv[1:] over when argv[0] == "serve"; the classic parser is untouched.
Exit codes: 0 ok (Ctrl+C), 1 configuration error (including a non-loopback --host without
--allow-remote, --require-token with the token variable empty, a missing API key),
2 a tick rolled back.

The engine is built by cli.engine_from_args and the narrator by cli._narrator (same LLM
options as --run), so this module never touches state classes itself.
"""
from __future__ import annotations

import argparse
import asyncio
import ipaddress
import logging
import sys
from pathlib import Path

from .. import cli
from ..config import M2, ConfigError
from ..narrative import secrets
from . import serve_config
from .clock import RealClock
from .danmaku import MockDanmakuSource
from .server import StageServer
from .session import ACTION_PAUSE, LiveSession

EXIT_OK = 0
EXIT_CONFIG_ERROR = 1
EXIT_ROLLED_BACK = 2
LOOPBACK_NAMES = frozenset({"localhost"})
DANMAKU_CHOICES = ("off", "mock")


def _positive_int(text: str) -> int:
    value = int(text)
    if value < 1:
        raise argparse.ArgumentTypeError("must be >= 1")
    return value


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="python -m redship_engine serve",
                                description="红船·星泊 live WebSocket service (protocol redship.stage v1)")
    net = p.add_argument_group("network")
    net.add_argument("--host", help="bind address (default serve.yaml server.host = 127.0.0.1)")
    net.add_argument("--port", type=int, help="port (default serve.yaml server.port = 8765)")
    net.add_argument("--allow-remote", action="store_true",
                     help="allow a non-loopback --host (no full auth, no encryption: trusted LAN only)")
    net.add_argument("--allow-origin", action="append", default=[], metavar="URL",
                     help="add an allowed Origin (repeatable), e.g. http://localhost:5180")
    net.add_argument("--require-token", action="store_true",
                     help="fail unless the token variable (serve.yaml auth.token_env) is set")
    run = p.add_argument_group("timing")
    run.add_argument("--tick-seconds", type=float, help="seconds per round (>= 1)")
    run.add_argument("--time-scale", type=float, help="divide every duration by this (0.1 - 20)")
    run.add_argument("--start-paused", action="store_true", help="start paused (resume from a debug client)")
    run.add_argument("--watch-only", action="store_true",
                     help="narrate every event and let the rules-based captain decide without audience voting")
    run.add_argument("--max-rounds", type=_positive_int, metavar="N",
                     help="stop advancing after N rounds; the service keeps running")
    run.add_argument("--danmaku", choices=DANMAKU_CHOICES, default="off", help="live-comment votes source")
    files = p.add_argument_group("files")
    files.add_argument("--serve-config", help="serve.yaml path")
    files.add_argument("--out-dir", help="output directory (default serve.yaml output.dir)")
    files.add_argument("--seed", type=int, help="override engine.seed")
    files.add_argument("--params", help="params.yaml path")
    files.add_argument("--init-state", help="init_state.yaml path")
    files.add_argument("--tag-catalog", help="tag_catalog.yaml path")
    files.add_argument("--events", help="events.yaml path")
    llm = p.add_argument_group("LLM narration (same as --run)")
    llm.add_argument("--llm", choices=cli.LLM_PROVIDERS, help="override llm.yaml provider")
    llm.add_argument("--model", help="override the provider model")
    llm.add_argument("--base-url", help="override the provider base_url")
    llm.add_argument("--llm-config", help="llm.yaml path")
    llm.add_argument("--env-file", help=".env path (default: llm.yaml dotenv.path under backend/)")
    return p


def is_loopback(host: str) -> bool:
    if host in LOOPBACK_NAMES:
        return True
    try:
        return ipaddress.ip_address(host.split("%", 1)[0]).is_loopback
    except ValueError:
        return False


def remote_warnings(host: str, has_token: bool, token_env: str) -> list[str]:
    """stderr warnings for a non-loopback bind (--allow-remote). Without a token the debug role
    is self-declared in hello, so anyone on the network can pause / step / switch cameras."""
    out = [f"WARNING: binding {host}. This service has no full authentication and no encryption; "
           "use it only on a trusted LAN and never expose it to the internet."]
    if not has_token:
        out.append(f"WARNING: environment variable {token_env} is empty: any client that can reach {host} "
                   "can claim the debug role and pause / step the session and switch cameras. "
                   f"Set {token_env} and add --require-token.")
    return out


def _overrides(args) -> dict:
    out: dict = {}
    server = {k: v for k, v in (("host", args.host), ("port", args.port)) if v is not None}
    clock = {k: v for k, v in (("tick_seconds", args.tick_seconds), ("time_scale", args.time_scale))
             if v is not None}
    if server:
        out["server"] = server
    if clock:
        out["clock"] = clock
    return out


def _load_serve(args, cfg) -> serve_config.ServeConfig:
    overrides = _overrides(args)
    scfg = serve_config.load_serve_config(args.serve_config, cfg, overrides=overrides)
    extra = [o for o in args.allow_origin if o not in scfg.raw["server"]["allowed_origins"]]
    if extra:
        overrides.setdefault("server", {})["allowed_origins"] = [*scfg.raw["server"]["allowed_origins"], *extra]
        scfg = serve_config.load_serve_config(args.serve_config, cfg, overrides=overrides)
    return scfg


def _error(message: str) -> int:
    print(secrets.redact(f"config error: {message}"), file=sys.stderr)
    return EXIT_CONFIG_ERROR


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    try:
        cfg, engine = cli.engine_from_args(args, milestone=M2)
        scfg = _load_serve(args, cfg)
    except ConfigError as exc:
        return cli._config_error(exc, secrets.redact)

    host = scfg.raw["server"]["host"]
    if not is_loopback(host):
        if not args.allow_remote:
            return _error(f"host {host} is not a loopback address; add --allow-remote to bind it anyway")
        for line in remote_warnings(host, scfg.token is not None, scfg.raw["auth"]["token_env"]):
            print(line, file=sys.stderr)
    if args.require_token and scfg.token is None:
        return _error(f"--require-token but environment variable {scfg.raw['auth']['token_env']} is empty")

    try:
        llm_cfg, client = cli._narrator(args, cfg)
    except ConfigError as exc:
        return cli._config_error(exc, secrets.redact)
    except secrets.MissingApiKey as exc:
        return _error(f"missing API key env var {exc.env_name}")

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s",
                        stream=sys.stderr)
    root_filter = secrets.RedactingFilter((scfg.token,))
    for handler in logging.getLogger().handlers:
        handler.addFilter(root_filter)

    out_dir = Path(args.out_dir if args.out_dir else scfg.raw["output"]["dir"])
    try:
        return asyncio.run(_serve(args, cfg, llm_cfg, client, scfg, engine, out_dir))
    except KeyboardInterrupt:
        print("interrupted", file=sys.stderr)
        return EXIT_OK


async def _serve(args, cfg, llm_cfg, client, scfg, engine, out_dir: Path) -> int:
    clock = RealClock()
    danmaku = None
    if args.danmaku == "mock":
        mock = scfg.raw["danmaku"]["mock"]
        danmaku = MockDanmakuSource(cfg.seed, mock["votes_per_second"], mock["distribution"], clock)
    session = LiveSession(engine, cfg, llm_cfg, client, scfg, clock, out_dir, danmaku=danmaku,
                          watch_only=args.watch_only)
    if args.start_paused:
        session.control(ACTION_PAUSE)
    server = StageServer(session, scfg)
    runner = None
    try:
        try:
            host, port = await server.start()
        except OSError as exc:
            return _error(f"cannot bind {scfg.raw['server']['host']}:{scfg.raw['server']['port']}: {exc}")
        print(f"serving ws://{host}:{port}{scfg.raw['server']['path']} "
              f"(llm {llm_cfg.provider}, tick {scfg.tick_seconds:g}s, time scale {scfg.time_scale:g}, "
              f"mode {'watch-only' if args.watch_only else 'audience-vote'}, "
              f"auth {'token' if scfg.token else 'none'}, out {out_dir})", flush=True)
        runner = asyncio.ensure_future(session.run(args.max_rounds))
        await runner
        if session.rolled_back:
            print("rolled back: stopping", file=sys.stderr)
            return EXIT_ROLLED_BACK
        print(f"reached {session.rounds_done} rounds; still serving (Ctrl+C to stop)", flush=True)
        await asyncio.Event().wait()
        return EXIT_OK
    finally:
        if runner is not None and not runner.done():
            runner.cancel()
            try:
                await runner
            except asyncio.CancelledError:
                pass
        await server.close()
        await client.provider.aclose()
