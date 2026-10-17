"""llm.yaml provider resolution and key handling (be-m3 §5.2, D9). Fake keys only."""
import logging
import os

import pytest
import yaml

from redship_engine.config import ConfigError, thaw
from redship_engine.narrative import llm_config
from redship_engine.narrative.secrets import (
    MissingApiKey, RedactingFilter, get_api_key, load_dotenv, redact)
from tests.conftest import FAKE_KEY, deep_merge

TEST_VAR_A = "REDSHIP_TEST_DOTENV_A"
TEST_VAR_B = "REDSHIP_TEST_DOTENV_B"
TEST_VAR_C = "REDSHIP_TEST_DOTENV_C"


def _write_llm(tmp_path, overrides):
    base = yaml.safe_load(llm_config.DEFAULT_LLM_CONFIG.read_text(encoding="utf-8"))
    path = tmp_path / "llm.yaml"
    path.write_text(yaml.safe_dump(deep_merge(base, overrides), allow_unicode=True, sort_keys=False),
                    encoding="utf-8")
    return path


# ---------------------------------------------------------------- provider resolution

@pytest.mark.parametrize("name, base_url, model, env, token_param, send_temperature, extra", [
    ("openai", "https://api.openai.com/v1", "gpt-6-luna", "OPENAI_API_KEY", "max_completion_tokens", False,
     {"reasoning_effort": "none"}),
    ("deepseek", "https://api.deepseek.com", "deepseek-flash", "DEEPSEEK_API_KEY", "max_tokens", True,
     {"thinking": {"type": "disabled"}}),
])
def test_remote_provider_defaults(cfg_m2, name, base_url, model, env, token_param, send_temperature, extra):
    llm = llm_config.load_llm_config(None, cfg_m2, provider=name)
    assert (llm.provider, llm.base_url, llm.model, llm.api_key_env) == (name, base_url, model, env)
    assert llm.api_key_required is True
    assert llm.token_param == token_param
    assert llm.send_temperature is send_temperature
    assert thaw(llm.extra_body) == extra


def test_custom_provider_with_overrides(cfg_m2):
    llm = llm_config.load_llm_config(None, cfg_m2, provider="custom", model="qwen-local",
                                     base_url="http://127.0.0.1:8000/v1/")
    assert llm.provider == "custom"
    assert llm.model == "qwen-local"
    assert llm.base_url == "http://127.0.0.1:8000/v1"
    assert llm.api_key_env == "CUSTOM_LLM_API_KEY"
    assert llm.token_param == "max_tokens" and llm.send_temperature is True
    assert dict(llm.extra_body) == {}


def test_custom_provider_from_yaml(cfg_m2, tmp_path):
    path = _write_llm(tmp_path, {"provider": "custom",
                                 "providers": {"custom": {"model": "m1", "base_url": "https://llm.example.test/v1",
                                                          "api_key_required": False}}})
    llm = llm_config.load_llm_config(path, cfg_m2)
    assert (llm.provider, llm.model, llm.base_url) == ("custom", "m1", "https://llm.example.test/v1")
    assert llm.api_key_required is False


def test_mock_default(llm_cfg):
    assert llm_cfg.provider == "mock"
    assert llm_cfg.base_url is None and llm_cfg.api_key_env is None
    assert llm_cfg.api_key_required is False


def test_model_and_base_url_override(cfg_m2):
    llm = llm_config.load_llm_config(None, cfg_m2, provider="deepseek", model="deepseek-v4-pro",
                                     base_url="https://proxy.example.test/")
    assert llm.model == "deepseek-v4-pro"
    assert llm.base_url == "https://proxy.example.test"
    llm = llm_config.load_llm_config(None, cfg_m2, provider="openai", model="gpt-6.1-sol")
    assert llm.model == "gpt-6.1-sol" and llm.base_url == "https://api.openai.com/v1"


@pytest.mark.parametrize("kwargs, missing", [
    ({"base_url": "https://llm.example.test/v1"}, "model"),
    ({"model": "m1"}, "base_url"),
    ({}, "model"),
])
def test_custom_missing_model_or_base_url(cfg_m2, kwargs, missing):
    with pytest.raises(ConfigError) as info:
        llm_config.load_llm_config(None, cfg_m2, provider="custom", **kwargs)
    assert info.value.key_path == ("providers", "custom", missing)


def test_bad_base_url_scheme(cfg_m2):
    with pytest.raises(ConfigError):
        llm_config.load_llm_config(None, cfg_m2, provider="custom", model="m", base_url="ftp://x.example.test")


# ---------------------------------------------------------------- P5 §3.7 new keys

def test_p5_defaults(llm_cfg, cfg_m2):
    raw = llm_cfg.raw
    assert raw["stream_idle_timeout_seconds"] == 6.0
    assert raw["rate_limit"]["burst"] == 2
    assert raw["length_retry_factor"] == 1.5
    assert thaw(raw["max_tokens_cap"]) == {"stage1": 1600, "stage2": 600}
    assert set(raw["narrative"]["name_aliases"]) == set(cfg_m2.params["crew_order"])
    assert "林医生" in raw["narrative"]["name_aliases"]["lin_zhiwan"]
    assert all(len(p) >= 2 for phrases in raw["narrative"]["forbidden_phrases"].values() for p in phrases)


def test_single_char_forbidden_phrase_is_rejected(cfg_m2, tmp_path):
    path = _write_llm(tmp_path, {"narrative": {"forbidden_phrases": {"lin_zhiwan": ["滚"]}}})
    with pytest.raises(ConfigError) as info:
        llm_config.load_llm_config(path, cfg_m2)
    assert info.value.key_path[:3] == ("narrative", "forbidden_phrases", "lin_zhiwan")


@pytest.mark.parametrize("aliases, key_path", [
    ({"captain": ["船长"]}, ("narrative", "name_aliases", "captain")),
    ({"su_yan": ["林医生"]}, ("narrative", "name_aliases", "su_yan", 0)),
    ({"a_li": ["陈默"]}, ("narrative", "name_aliases", "a_li", 0)),
], ids=["extra-key", "alias-of-two", "other-crew-name"])
def test_bad_name_aliases(cfg_m2, tmp_path, aliases, key_path):
    path = _write_llm(tmp_path, {"narrative": {"name_aliases": aliases}})
    with pytest.raises(ConfigError) as info:
        llm_config.load_llm_config(path, cfg_m2)
    assert info.value.key_path == key_path


def test_max_tokens_cap_below_max_tokens(cfg_m2, tmp_path):
    path = _write_llm(tmp_path, {"max_tokens_cap": {"stage2": 200}})
    with pytest.raises(ConfigError) as info:
        llm_config.load_llm_config(path, cfg_m2)
    assert info.value.key_path == ("max_tokens_cap", "stage2")


def test_env_name_keys_allowed_only_when_asked(tmp_path):
    doc = {"auth": {"token_env": "REDSHIP_WS_TOKEN"}}
    llm_config.check_no_plaintext_secrets(doc, tmp_path / "serve.yaml", allow_env_names=True)
    with pytest.raises(ConfigError):
        llm_config.check_no_plaintext_secrets(doc, tmp_path / "llm.yaml")
    with pytest.raises(ConfigError):
        llm_config.check_no_plaintext_secrets({"auth": {"token": "x"}}, tmp_path / "serve.yaml",
                                              allow_env_names=True)


# ---------------------------------------------------------------- .env

def test_load_dotenv_does_not_override(tmp_path, monkeypatch):
    for name in (TEST_VAR_A, TEST_VAR_B, TEST_VAR_C, "REDSHIP_TEST_DOTENV_EMPTY"):
        monkeypatch.setenv(name, "placeholder")    # records the original state for teardown
        monkeypatch.delenv(name)
    monkeypatch.setenv(TEST_VAR_A, "from-environment")
    env_file = tmp_path / ".env"
    env_file.write_text("\n".join([
        "# comment line",
        "",
        f"{TEST_VAR_A}=from-file",
        f'{TEST_VAR_B}="quoted value"',
        f"  {TEST_VAR_C} = 'single'  ",
        "NOT A VALID LINE",
        "1BAD=nope",
        "REDSHIP_TEST_DOTENV_EMPTY=",
    ]), encoding="utf-8")
    names = load_dotenv(env_file)
    assert names == (TEST_VAR_B, TEST_VAR_C)
    assert os.environ[TEST_VAR_A] == "from-environment"
    assert os.environ[TEST_VAR_B] == "quoted value"
    assert os.environ[TEST_VAR_C] == "single"
    assert "REDSHIP_TEST_DOTENV_EMPTY" not in os.environ
    # Teardown restores the recorded original state, removing what load_dotenv set.


def test_load_dotenv_explicit_mapping_and_missing_file(tmp_path):
    env_file = tmp_path / ".env"
    env_file.write_text(f"OPENAI_API_KEY={FAKE_KEY}\nDEEPSEEK_API_KEY={FAKE_KEY}\n", encoding="utf-8")
    environ = {"OPENAI_API_KEY": "already-set"}
    names = load_dotenv(env_file, environ)
    assert names == ("DEEPSEEK_API_KEY",)
    assert FAKE_KEY not in names
    assert environ == {"OPENAI_API_KEY": "already-set", "DEEPSEEK_API_KEY": FAKE_KEY}
    assert load_dotenv(tmp_path / "absent.env", {}) == ()


# ---------------------------------------------------------------- keys

def test_missing_api_key_names_variable_only():
    with pytest.raises(MissingApiKey) as info:
        get_api_key("CUSTOM_LLM_API_KEY", True, env={})
    assert str(info.value) == "missing API key: environment variable CUSTOM_LLM_API_KEY is not set"
    assert info.value.env_name == "CUSTOM_LLM_API_KEY"
    with pytest.raises(MissingApiKey):
        get_api_key("CUSTOM_LLM_API_KEY", True, env={"CUSTOM_LLM_API_KEY": "   "})


def test_get_api_key_optional_and_present(fake_key):
    assert get_api_key("CUSTOM_LLM_API_KEY", False, env={}) is None
    assert get_api_key("OPENAI_API_KEY", True) == fake_key
    assert get_api_key("DEEPSEEK_API_KEY", True, env={"DEEPSEEK_API_KEY": f" {fake_key} "}) == fake_key


# ---------------------------------------------------------------- redaction

@pytest.mark.parametrize("text, leaked", [
    (f"key {FAKE_KEY} end", FAKE_KEY),
    ("Authorization: Bearer abc.def-123", "abc.def-123"),
    ("bearer   tok_abcdef", "tok_abcdef"),
    ('{"api_key": "plain-secret-value"}', "plain-secret-value"),
    ("token sk-proj_AbCdEf12345678 here", "sk-proj_AbCdEf12345678"),
])
def test_redact_patterns(text, leaked):
    out = redact(text)
    assert leaked not in out
    assert "***" in out


def test_redact_known_value_without_pattern():
    secret = "plainvalue-without-prefix-42"
    out = redact(f"server said {secret}!", extra_secrets=(secret, None, ""))
    assert out == "server said ***!"


def test_redact_leaves_ordinary_text():
    assert redact("第12回合 动力舱过载 sk-short") == "第12回合 动力舱过载 sk-short"


def test_redacting_filter(caplog):
    logger = logging.getLogger("redship_engine.narrative.test_redact")
    filt = RedactingFilter([FAKE_KEY])
    logger.addFilter(filt)
    try:
        with caplog.at_level(logging.WARNING, logger=logger.name):
            logger.warning("request failed key=%s header=%s", FAKE_KEY, "Bearer zzz-123")
            logger.warning(f"inline {FAKE_KEY}")
    finally:
        logger.removeFilter(filt)
    assert FAKE_KEY not in caplog.text
    assert "zzz-123" not in caplog.text
    assert caplog.text.count("***") >= 3
