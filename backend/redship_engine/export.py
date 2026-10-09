"""CSV / JSONL / console output (design §11, plan §3-§4). Read-only."""
from __future__ import annotations

import csv
import json
from pathlib import Path
from typing import Iterable, Sequence

from . import memory_system
from .config import Config
from .state_store import StateView


def csv_columns(crew_order: Sequence[str]) -> list[str]:
    """47 columns for 6 crew: round, stress x6, memory x6, affinity x30, event x4."""
    cols = ["round"]
    cols += [f"stress_{cid}" for cid in crew_order]
    cols += [f"memory_strongest_{cid}" for cid in crew_order]
    cols += [f"affinity_{src}__{dst}" for src in crew_order for dst in crew_order if src != dst]
    cols += ["event_triggered", "event_type", "chosen_option", "causal_tag"]
    return cols


def csv_row(record, view: StateView, cfg: Config) -> list[str]:
    decimals = cfg.params["export"]["csv_float_decimals"]
    crew_order = cfg.params["crew_order"]

    def num(x: float) -> str:
        return f"{x:.{decimals}f}"

    row = [str(record.round)]
    row += [num(view["crew"][cid]["stress"]) for cid in crew_order]
    for cid in crew_order:
        top = memory_system.strongest(view, cid)
        row.append(num(0.0 if top is None else top[1]))
    row += [num(view["affinity"][src][dst])
            for src in crew_order for dst in crew_order if src != dst]
    event = record.event
    if event is None:
        row += ["0", "", "", ""]
    else:
        row += ["1", event["event_id"], event["chosen_option"], event["causal_tag"]]
    return row


def _dumps(obj) -> str:
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"))


class CsvWriter:
    def __init__(self, path: str | Path, crew_order: Sequence[str]) -> None:
        self._fh = open(path, "w", encoding="utf-8", newline="")
        self._writer = csv.writer(self._fh)
        self._writer.writerow(csv_columns(crew_order))
        self._fh.flush()

    def write_row(self, row: Iterable[str]) -> None:
        self._writer.writerow(row)
        self._fh.flush()

    def close(self) -> None:
        self._fh.close()

    def __enter__(self) -> "CsvWriter":
        return self

    def __exit__(self, *exc) -> None:
        self.close()


class JsonlWriter:
    def __init__(self, path: str | Path) -> None:
        self._fh = open(path, "w", encoding="utf-8", newline="\n")

    def write(self, record) -> None:
        self._fh.write(_dumps(record.to_json()) + "\n")
        self._fh.flush()

    def write_rollback(self, round_no: int, cause: BaseException) -> None:
        line = {"round": round_no, "rolled_back": True, "error": f"{type(cause).__name__}: {cause}"}
        self._fh.write(_dumps(line) + "\n")
        self._fh.flush()

    def close(self) -> None:
        self._fh.close()

    def __enter__(self) -> "JsonlWriter":
        return self

    def __exit__(self, *exc) -> None:
        self.close()


def console_line(record, cfg: Config) -> str:
    """`round 12 | 老周 71.2 ... | EVT_X → A TAG_Y` (arrow part only when an event fired)."""
    chars = cfg.params["characters"]
    parts = " ".join(f"{chars[cid]['short']} {record.crew[cid]['stress']:.1f}"
                     for cid in cfg.params["crew_order"])
    line = f"round {record.round} | {parts}"
    if record.event is not None:
        e = record.event
        line += f" | {e['event_id']} → {e['chosen_option']} {e['causal_tag']}"
    return line
