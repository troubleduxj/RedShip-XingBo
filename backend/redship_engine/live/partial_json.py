"""Partial JSON string extraction for stage 1 streaming (P5 §3.1 / §3.6).

extract_partial_string(text, key) reads a possibly incomplete JSON object prefix and returns
the part of the top-level string field `key` that has arrived so far (escapes decoded), or
None when the field has not started. An escape sequence cut in the middle (a lone "\\" or an
incomplete "\\uXXXX") is held back until it is complete.
"""
from __future__ import annotations

from types import MappingProxyType

SIMPLE_ESCAPES = MappingProxyType({"\"": "\"", "\\": "\\", "/": "/", "b": "\b", "f": "\f", "n": "\n",
                                   "r": "\r", "t": "\t"})
HEX_DIGITS = 4
HIGH_SURROGATES = (0xD800, 0xDBFF)
LOW_SURROGATES = (0xDC00, 0xDFFF)
WHITESPACE = " \t\r\n"


def _read_string(text: str, start: int) -> tuple[str, int, bool]:
    """Decode the JSON string whose opening quote is at start - 1.
    Returns (decoded, index after the closing quote or len(text), closed)."""
    out = []
    i = start
    n = len(text)
    while i < n:
        ch = text[i]
        if ch == "\"":
            return "".join(out), i + 1, True
        if ch != "\\":
            out.append(ch)
            i += 1
            continue
        if i + 1 >= n:
            break                                   # cut after the backslash
        esc = text[i + 1]
        if esc in SIMPLE_ESCAPES:
            out.append(SIMPLE_ESCAPES[esc])
            i += 2
            continue
        if esc != "u":
            out.append(esc)                         # invalid escape: keep the character
            i += 2
            continue
        digits = text[i + 2:i + 2 + HEX_DIGITS]
        if len(digits) < HEX_DIGITS:
            break                                   # cut inside \uXXXX
        try:
            code = int(digits, 16)
        except ValueError:
            i += 2
            continue
        step = 2 + HEX_DIGITS
        if HIGH_SURROGATES[0] <= code <= HIGH_SURROGATES[1]:
            tail = text[i + step:i + step + 2 + HEX_DIGITS]
            if len(tail) < 2 + HEX_DIGITS:
                break                               # wait for the low surrogate
            if tail.startswith("\\u"):
                try:
                    low = int(tail[2:], 16)
                except ValueError:
                    low = -1
                if LOW_SURROGATES[0] <= low <= LOW_SURROGATES[1]:
                    out.append(chr(0x10000 + ((code - 0xD800) << 10) + (low - 0xDC00)))
                    i += 2 * step
                    continue
        out.append(chr(code))
        i += step
    return "".join(out), n, False


def _skip_value(text: str, i: int) -> int:
    """Index after the JSON value starting at i (or len(text) when it is incomplete)."""
    n = len(text)
    if i >= n:
        return n
    if text[i] == "\"":
        return _read_string(text, i + 1)[1]
    if text[i] in "{[":
        depth = 0
        while i < n:
            ch = text[i]
            if ch == "\"":
                i = _read_string(text, i + 1)[1]
                continue
            if ch in "{[":
                depth += 1
            elif ch in "}]":
                depth -= 1
                if depth == 0:
                    return i + 1
            i += 1
        return n
    while i < n and text[i] not in ",}":
        i += 1
    return i


def extract_partial_string(text: str, key: str) -> str | None:
    """Arrived part of the top-level string field `key` of a JSON object prefix."""
    i = text.find("{")
    if i < 0:
        return None
    i += 1
    n = len(text)
    while i < n:
        while i < n and text[i] in WHITESPACE + ",":
            i += 1
        if i >= n or text[i] != "\"":
            return None
        name, i, closed = _read_string(text, i + 1)
        if not closed:
            return None
        while i < n and text[i] in WHITESPACE:
            i += 1
        if i >= n or text[i] != ":":
            return None
        i += 1
        while i < n and text[i] in WHITESPACE:
            i += 1
        if i >= n:
            return "" if name == key else None
        if name == key:
            if text[i] != "\"":
                return None
            return _read_string(text, i + 1)[0]
        i = _skip_value(text, i)
    return None
