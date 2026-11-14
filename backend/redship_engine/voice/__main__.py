"""CLI: python -m redship_engine.voice demo|speak|list|serve

Examples:
  python -m redship_engine.voice list
  python -m redship_engine.voice demo
  python -m redship_engine.voice demo --out-dir out/voice_cast --no-play
  python -m redship_engine.voice speak --id <character_id> --text "确认。闸已锁死。"
  python -m redship_engine.voice serve --port 8766
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

from .cast import example_line, list_cast, load_voice_cast, resolve_preset
from .tts import speak


def _cmd_list(_: argparse.Namespace) -> int:
    cast = load_voice_cast()
    for cid in list_cast(cast):
        p = resolve_preset(cid, cast)
        print(f"{cid}\t{p.get('name', '')}\t{p['voice']}\trate={p['rate']}\tpitch={p['pitch']}")
    return 0


def _cmd_speak(args: argparse.Namespace) -> int:
    text = args.text or example_line(args.id)
    out = Path(args.out) if args.out else None
    path = speak(args.id, text, out=out, play=not args.no_play)
    print(f"ok\t{args.id}\t{path}")
    return 0


def _cmd_demo(args: argparse.Namespace) -> int:
    cast = load_voice_cast()
    out_dir = Path(args.out_dir) if args.out_dir else Path("out") / "voice_cast"
    out_dir.mkdir(parents=True, exist_ok=True)
    ids = list_cast(cast)
    if args.id:
        ids = [args.id]
    for cid in ids:
        text = example_line(cid, cast)
        dest = out_dir / f"{cid}.mp3"
        print(f"synthesize\t{cid}\t{text}")
        path = speak(cid, text, out=dest, play=not args.no_play, cast=dict(cast))
        print(f"ok\t{cid}\t{path}")
    print(f"done\t{out_dir.resolve()}")
    return 0


def _cmd_serve(args: argparse.Namespace) -> int:
    from .serve import run
    run(host=args.host, port=args.port)
    return 0


def main(argv: list[str] | None = None) -> int:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser(prog="python -m redship_engine.voice")
    sub = p.add_subparsers(dest="cmd", required=True)

    pl = sub.add_parser("list", help="list character_id presets")
    pl.set_defaults(func=_cmd_list)

    ps = sub.add_parser("speak", help="speak one line by character_id")
    ps.add_argument("--id", required=True, help="character_id")
    ps.add_argument("--text", default="", help="utterance; default = doc example")
    ps.add_argument("--out", default="", help="mp3 output path")
    ps.add_argument("--no-play", action="store_true")
    ps.set_defaults(func=_cmd_speak)

    pd = sub.add_parser("demo", help="synthesize (+play) all six example lines")
    pd.add_argument("--id", default="", help="only one character_id")
    pd.add_argument("--out-dir", default="out/voice_cast")
    pd.add_argument("--no-play", action="store_true", help="write mp3 only")
    pd.set_defaults(func=_cmd_demo)

    pv = sub.add_parser("serve", help="local HTTP /speak?id=&text= → audio/mpeg")
    pv.add_argument("--host", default="127.0.0.1")
    pv.add_argument("--port", type=int, default=8766)
    pv.set_defaults(func=_cmd_serve)

    args = p.parse_args(argv)
    return args.func(args)


if __name__ == "__main__":
    raise SystemExit(main())
