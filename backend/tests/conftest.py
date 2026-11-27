"""Shared fixtures (plan D11). Parameter changes in tests always go through
write_params / write_init_state, never through switches in the engine code."""
from __future__ import annotations

import copy
import ipaddress
import socket
from asyncio import proactor_events, selector_events
from pathlib import Path

import pytest
import yaml

from redship_engine import config as config_mod
from redship_engine.narrative import llm_config

BACKEND_DIR = Path(__file__).resolve().parents[1]

# Override value that removes the key instead of replacing it.
DELETE = "__DELETE__"

# Fake key used by every test that needs one; the real keys in the environment are never read.
FAKE_KEY = "sk-test-FAKEKEY1234567890"
API_KEY_ENVS = ("OPENAI_API_KEY", "DEEPSEEK_API_KEY", "CUSTOM_LLM_API_KEY")
LOOPBACK_NAMES = ("localhost",)
NETWORK_DISABLED = "network disabled in tests"
PROXY_ENVS = ("HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "all_proxy")


# ---------------------------------------------------------------- network guard (be-m3 §8)

def _is_loopback(host) -> bool:
    if isinstance(host, bytes):
        host = host.decode("ascii", "replace")
    if host is None or host == "" or host in LOOPBACK_NAMES:
        return True
    try:
        return ipaddress.ip_address(str(host).split("%", 1)[0]).is_loopback
    except ValueError:
        return False


def _check_address(address) -> None:
    # AF_INET / AF_INET6 addresses are tuples; anything else (AF_UNIX paths) is local.
    if isinstance(address, tuple) and address and not _is_loopback(address[0]):
        raise RuntimeError(NETWORK_DISABLED)


def _guard(original):
    def guarded(self, address, *args, **kwargs):
        _check_address(address)
        return original(self, address, *args, **kwargs)
    return guarded


def _guard_sock_connect(original):
    async def guarded(self, sock, address):
        _check_address(address)
        return await original(self, sock, address)
    return guarded


@pytest.fixture(autouse=True)
def _no_network(request, monkeypatch):
    """Non-live tests may only reach loopback addresses (Windows asyncio needs a loopback
    socketpair). Covers socket.connect/connect_ex, DNS lookups and the asyncio event loops'
    sock_connect (the proactor loop does not go through socket.connect)."""
    if request.node.get_closest_marker("live"):
        return
    # A local proxy (env vars or the Windows registry, both honoured by httpx/urllib) listens on
    # loopback and would forward to the internet, so proxies are switched off as well.
    for name in PROXY_ENVS:
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv("NO_PROXY", "*")
    monkeypatch.setattr(socket.socket, "connect", _guard(socket.socket.connect))
    monkeypatch.setattr(socket.socket, "connect_ex", _guard(socket.socket.connect_ex))
    original_getaddrinfo = socket.getaddrinfo

    def getaddrinfo(host, *args, **kwargs):
        if not _is_loopback(host):
            raise RuntimeError(NETWORK_DISABLED)
        return original_getaddrinfo(host, *args, **kwargs)

    monkeypatch.setattr(socket, "getaddrinfo", getaddrinfo)
    for loop_cls in (selector_events.BaseSelectorEventLoop, proactor_events.BaseProactorEventLoop):
        monkeypatch.setattr(loop_cls, "sock_connect", _guard_sock_connect(loop_cls.sock_connect))


def pytest_collection_modifyitems(config, items):
    """live tests run only when the -m expression mentions live."""
    if "live" in (config.getoption("-m") or ""):
        return
    skip = pytest.mark.skip(reason="live provider test; run with -m live")
    for item in items:
        if item.get_closest_marker("live"):
            item.add_marker(skip)


def deep_merge(base: dict, overrides: dict) -> dict:
    out = copy.deepcopy(base)
    for key, value in overrides.items():
        if value == DELETE:
            out.pop(key, None)
        elif isinstance(value, dict) and isinstance(out.get(key), dict):
            out[key] = deep_merge(out[key], value)
        else:
            out[key] = copy.deepcopy(value)
    return out


def _write_merged(source: Path, tmp_path: Path, name: str, overrides: dict) -> Path:
    base = yaml.safe_load(source.read_text(encoding="utf-8"))
    path = Path(tmp_path) / name
    path.write_text(yaml.safe_dump(deep_merge(base, overrides), allow_unicode=True, sort_keys=False),
                    encoding="utf-8")
    return path


@pytest.fixture
def write_params():
    """write_params(tmp_path, overrides) -> Path of a deep-merged copy of params.yaml."""
    def _write(tmp_path: Path, overrides: dict) -> Path:
        return _write_merged(config_mod.DEFAULT_PARAMS, tmp_path, "params.yaml", overrides)
    return _write


@pytest.fixture
def write_init_state():
    """write_init_state(tmp_path, overrides) -> Path of a deep-merged copy of init_state.yaml."""
    def _write(tmp_path: Path, overrides: dict) -> Path:
        return _write_merged(config_mod.DEFAULT_INIT_STATE, tmp_path, "init_state.yaml", overrides)
    return _write


@pytest.fixture
def cfg_m1():
    return config_mod.load_config(milestone=1)


@pytest.fixture
def cfg_m2():
    return config_mod.load_config(milestone=2)


# Season units (docs/04第一季大纲.md) fire at fixed rounds and shift the default run's timeline.
# Tests that rely on everyday events happening to occur within N rounds of the default run use
# this world, where every season milestone lies past any simulated round.
SEASON_OFF_ROUND = 10**6


def season_off_config(tmp_path: Path, milestone: int = 2):
    """load_config with every events.season_milestones entry moved out of reach."""
    base = yaml.safe_load(config_mod.DEFAULT_PARAMS.read_text(encoding="utf-8"))
    names = base["events"].get("season_milestones") or {}
    path = _write_merged(config_mod.DEFAULT_PARAMS, tmp_path, "params_season_off.yaml",
                         {"events": {"season_milestones": {n: SEASON_OFF_ROUND for n in names}}})
    return config_mod.load_config(milestone=milestone, params_path=path)


@pytest.fixture
def cfg_m2_season_off(tmp_path):
    return season_off_config(tmp_path)


@pytest.fixture
def llm_cfg(cfg_m2):
    """Default llm.yaml (provider mock)."""
    return llm_config.load_llm_config(None, cfg_m2)


@pytest.fixture
def fake_key(monkeypatch):
    """Replace every provider key variable with FAKE_KEY (real values are never read) and
    return the fake value."""
    for name in API_KEY_ENVS:
        monkeypatch.delenv(name, raising=False)
        monkeypatch.setenv(name, FAKE_KEY)
    return FAKE_KEY
