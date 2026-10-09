"""API key handling (be-m3 D9): keys come only from environment variables.

load_dotenv() fills missing variables from a .env file and never overrides existing ones.
get_api_key() reads one variable; errors name the variable, never the value.
redact() / RedactingFilter scrub known key values and key-shaped strings from text and logs.
Nothing here caches a key at module level: known values are passed in per call / instance.
"""
from __future__ import annotations

import logging
import os
import re
from pathlib import Path
from typing import Iterable, Mapping, MutableMapping

REDACTED = "***"
# Shortest known value that redact() replaces literally (avoids scrubbing "a" everywhere).
MIN_SECRET_CHARS = 4
ENV_NAME_PATTERN = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")
QUOTES = ("'", '"')
# (pattern, replacement) pairs applied after the literal known values.
REDACT_PATTERNS = (
    (re.compile(r"(?i)\bBearer\s+\S+"), "Bearer " + REDACTED),
    (re.compile(r"sk-[A-Za-z0-9_\-]{8,}"), REDACTED),
    (re.compile(r"(?i)(\"api_key\"\s*:\s*\")[^\"]+(\")"), r"\g<1>" + REDACTED + r"\g<2>"),
)


class MissingApiKey(Exception):
    """The provider needs a key and the environment variable is unset or empty.
    The message names the variable only."""

    def __init__(self, env_name: str) -> None:
        self.env_name = env_name
        super().__init__(f"missing API key: environment variable {env_name} is not set")


def _unquote(value: str) -> str:
    if len(value) >= 2 and value[0] == value[-1] and value[0] in QUOTES:
        return value[1:-1]
    return value


def load_dotenv(path: str | Path, environ: MutableMapping[str, str] | None = None) -> tuple[str, ...]:
    """Read KEY=VALUE lines into environ (default os.environ) without overriding existing
    variables. Blank lines, # comments, malformed lines and empty values are skipped.
    A missing file is not an error. Returns the names that were set, never the values."""
    environ = os.environ if environ is None else environ
    path = Path(path)
    if not path.is_file():
        return ()
    names = []
    for raw in path.read_text(encoding="utf-8-sig").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        name, value = line.split("=", 1)
        name = name.strip()
        value = _unquote(value.strip())
        if not ENV_NAME_PATTERN.match(name) or not value or name in environ:
            continue
        environ[name] = value
        names.append(name)
    return tuple(names)


def get_api_key(env_name: str, required: bool, env: Mapping[str, str] | None = None) -> str | None:
    """Value of env_name (default os.environ); None when unset/blank and not required.
    Raises MissingApiKey when required and unset/blank."""
    env = os.environ if env is None else env
    value = env.get(env_name)
    if value is None or not value.strip():
        if required:
            raise MissingApiKey(env_name)
        return None
    return value.strip()


def redact(text: str, extra_secrets: Iterable[str | None] = ()) -> str:
    """Replace known secret values and key-shaped strings (sk-…, Bearer …, "api_key": "…")
    with ***."""
    out = str(text)
    known = sorted({s for s in extra_secrets if s and len(s) >= MIN_SECRET_CHARS}, key=len, reverse=True)
    for secret in known:
        out = out.replace(secret, REDACTED)
    for pattern, replacement in REDACT_PATTERNS:
        out = pattern.sub(replacement, out)
    return out


class RedactingFilter(logging.Filter):
    """Logging filter that renders the message and redacts it (msg and args together).
    Known secret values are given per instance."""

    def __init__(self, secrets: Iterable[str | None] = (), name: str = "") -> None:
        super().__init__(name)
        self._secrets = tuple(s for s in secrets if s)

    def filter(self, record: logging.LogRecord) -> bool:
        try:
            message = record.getMessage()
        except (TypeError, ValueError):
            message = f"{record.msg} {record.args}"
        record.msg = redact(message, self._secrets)
        record.args = ()
        if record.exc_text:
            record.exc_text = redact(record.exc_text, self._secrets)
        return True
