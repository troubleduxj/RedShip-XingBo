"""Load llm.yaml into a frozen LlmConfig (be-m3 D3 / D9 / §5.2).

Order: read YAML -> plaintext-secret scan -> JSON Schema -> cross-file checks against
params.yaml -> provider resolution with CLI overrides. The secret scan runs before the
schema so that a secret-like value never ends up in a schema error message.
API keys are never read here: llm.yaml only names the environment variable.
"""
from __future__ import annotations

import logging
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Mapping
from urllib.parse import urlsplit

from ..config import DATA_DIR, Config, ConfigError, _check_key_set, freeze, load_yaml, validate

DEFAULT_LLM_CONFIG = DATA_DIR / "llm.yaml"
LLM_SCHEMA = "llm_schema"
PROVIDER_MOCK = "mock"
MOCK_TOKEN_PARAM = "max_tokens"

# Key names that look like credentials (substring match on the lower-cased key) ...
SECRET_KEY_WORDS = ("api_key", "apikey", "secret", "password", "token", "key")
# ... except these structural names, which never hold a credential.
SECRET_KEY_ALLOWED = frozenset({
    "api_key_env", "token_param", "max_tokens", "token_keywords", "token_instruction_template",
    "token_template", "api_key_required", "token_action_max_chars", "max_tokens_cap",
})
# Suffix of key names that only name an environment variable (other config files, e.g. serve.yaml).
ENV_NAME_KEY_SUFFIX = "_env"
# String values that look like a credential.
SECRET_VALUE_PATTERNS = (
    re.compile(r"^sk-[A-Za-z0-9_-]{8,}"),
    re.compile(r"(?i)\bbearer\s"),
)
LOOPBACK_HOSTS = frozenset({"localhost", "127.0.0.1", "::1"})
URL_SCHEMES = ("http", "https")

logger = logging.getLogger("redship_engine.narrative")


@dataclass(frozen=True)
class LlmConfig:
    """Frozen llm.yaml plus the resolved provider settings (CLI overrides applied).

    raw is the whole validated document (frozen); the other fields describe the
    selected provider. base_url / api_key_env are None for mock."""
    raw: Mapping[str, Any]
    path: str
    provider: str
    model: str
    base_url: str | None
    api_key_env: str | None
    api_key_required: bool
    token_param: str
    send_temperature: bool
    extra_body: Mapping[str, Any]


def looks_like_secret(value: str) -> bool:
    return any(p.search(value) for p in SECRET_VALUE_PATTERNS)


def _is_secret_key(key: str, allow_env_names: bool = False) -> bool:
    lowered = key.lower()
    if lowered in SECRET_KEY_ALLOWED:
        return False
    if allow_env_names and lowered.endswith(ENV_NAME_KEY_SUFFIX):
        return False
    return any(word in lowered for word in SECRET_KEY_WORDS)


def check_no_plaintext_secrets(doc: Any, file, key_path: tuple = (), *,
                               allow_env_names: bool = False) -> None:
    """Reject credential-like key names and values anywhere in the document.
    allow_env_names: key names ending in '_env' (they name a variable) are allowed too.
    The error names the key path only, never the value."""
    if isinstance(doc, Mapping):
        for key, value in doc.items():
            path = (*key_path, key)
            if _is_secret_key(str(key), allow_env_names):
                raise ConfigError("credential-like key is not allowed in this file; "
                                  "put the secret in an environment variable and name it in a *_env key",
                                  file=file, key_path=path)
            check_no_plaintext_secrets(value, file, path, allow_env_names=allow_env_names)
    elif isinstance(doc, (list, tuple)):
        for idx, value in enumerate(doc):
            check_no_plaintext_secrets(value, file, (*key_path, idx), allow_env_names=allow_env_names)
    elif isinstance(doc, str) and looks_like_secret(doc):
        raise ConfigError("value looks like a plaintext API key; use api_key_env instead",
                          file=file, key_path=key_path)


def check_llm_semantics(doc: Mapping, cfg: Config, file) -> None:
    """Cross-file rules against params.yaml (plan D3)."""
    params = cfg.params
    narrative = doc["narrative"]
    _check_key_set(narrative["room_labels"].keys(), params["world"]["room_ids"], file,
                   ("narrative", "room_labels"))
    for table in ("token_keywords", "forbidden_phrases", "name_aliases"):
        _check_key_set(narrative[table].keys(), params["crew_order"], file, ("narrative", table))
    owners: dict[str, str] = {}
    for cid, char in params["characters"].items():
        owners[char["name"]] = cid
        owners[char["short"]] = cid
    for cid, aliases in narrative["name_aliases"].items():
        for idx, alias in enumerate(aliases):
            if owners.setdefault(alias, cid) != cid:
                raise ConfigError(f"alias {alias!r} already names {owners[alias]}", file=file,
                                  key_path=("narrative", "name_aliases", cid, idx))
    for stage, cap in doc["max_tokens_cap"].items():
        if cap < doc["max_tokens"][stage]:
            raise ConfigError(f"max_tokens_cap {cap} is below max_tokens {doc['max_tokens'][stage]}",
                              file=file, key_path=("max_tokens_cap", stage))
    preview_seconds = params["vote"]["preview_seconds"]
    for name, seconds in doc["budget"].items():
        if seconds > preview_seconds:
            raise ConfigError(f"budget {seconds} s exceeds params vote.preview_seconds {preview_seconds} s",
                              file=file, key_path=("budget", name))


def _normalize_base_url(url: str, file, key_path) -> str:
    parts = urlsplit(url)
    if parts.scheme not in URL_SCHEMES or not parts.hostname:
        raise ConfigError("base_url must be an http(s):// URL", file=file, key_path=key_path)
    if parts.scheme != "https" and parts.hostname not in LOOPBACK_HOSTS:
        logger.warning("base_url uses plain http on a non-loopback host; the API key would travel unencrypted")
    return url.rstrip("/")


def _check_override(value: str | None, option: str, file) -> None:
    if value is None:
        return
    if not value.strip():
        raise ConfigError(f"{option} must not be empty", file=file, key_path=(option,))
    if looks_like_secret(value):
        raise ConfigError(f"{option} looks like a plaintext API key", file=file, key_path=(option,))


def resolve_provider(doc: Mapping, file, *, provider: str | None = None, model: str | None = None,
                     base_url: str | None = None) -> dict[str, Any]:
    """Selected provider settings with CLI overrides merged in. base_url is ignored for mock."""
    for value, option in ((provider, "--llm"), (model, "--model"), (base_url, "--base-url")):
        _check_override(value, option, file)
    name = provider if provider is not None else doc["provider"]
    if name not in doc["providers"]:
        raise ConfigError(f"unknown provider {name!r}; expected one of {sorted(doc['providers'])}",
                          file=file, key_path=("provider",))
    entry = doc["providers"][name]
    chosen_model = model if model is not None else entry["model"]
    if name == PROVIDER_MOCK:
        return {"provider": name, "model": chosen_model, "base_url": None, "api_key_env": None,
                "api_key_required": False, "token_param": MOCK_TOKEN_PARAM, "send_temperature": True,
                "extra_body": {}}
    chosen_url = base_url if base_url is not None else entry["base_url"]
    if not chosen_model:
        raise ConfigError(f"provider {name} needs a model (set it in llm.yaml or pass --model)",
                          file=file, key_path=("providers", name, "model"))
    if not chosen_url:
        raise ConfigError(f"provider {name} needs a base_url (set it in llm.yaml or pass --base-url)",
                          file=file, key_path=("providers", name, "base_url"))
    return {
        "provider": name,
        "model": chosen_model,
        "base_url": _normalize_base_url(chosen_url, file, ("providers", name, "base_url")),
        "api_key_env": entry["api_key_env"],
        "api_key_required": entry["api_key_required"],
        "token_param": entry["token_param"],
        "send_temperature": entry["send_temperature"],
        "extra_body": entry["extra_body"],
    }


def load_llm_config(path: str | Path | None, cfg: Config, *, provider: str | None = None,
                    model: str | None = None, base_url: str | None = None) -> LlmConfig:
    """Load, validate and freeze llm.yaml (path None -> DEFAULT_LLM_CONFIG). Raises ConfigError."""
    path = Path(path) if path is not None else DEFAULT_LLM_CONFIG
    doc = load_yaml(path)
    check_no_plaintext_secrets(doc, path)
    validate(doc, LLM_SCHEMA, path)
    check_llm_semantics(doc, cfg, path)
    resolved = resolve_provider(doc, path, provider=provider, model=model, base_url=base_url)
    return LlmConfig(
        raw=freeze(doc),
        path=str(path),
        provider=resolved["provider"],
        model=resolved["model"],
        base_url=resolved["base_url"],
        api_key_env=resolved["api_key_env"],
        api_key_required=bool(resolved["api_key_required"]),
        token_param=resolved["token_param"],
        send_temperature=bool(resolved["send_temperature"]),
        extra_body=freeze(resolved["extra_body"]),
    )
