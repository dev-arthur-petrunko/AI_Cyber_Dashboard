# Тести sanitize_secrets: секрети ніколи не потрапляють у логи/summary/n8n.
import os

from app.http_utils import sanitize_secrets


def test_masks_env_secret_values(monkeypatch):
    monkeypatch.setenv("SHODAN_API_KEY", "SECRET-SHODAN-VALUE-123456")
    msg = "HTTPSConnectionPool(host='api.shodan.io', url=/shodan/host/search?key=SECRET-SHODAN-VALUE-123456)"
    out = sanitize_secrets(msg)
    assert "SECRET-SHODAN-VALUE-123456" not in out
    assert "<SHODAN_API_KEY>" in out
    assert "api.shodan.io" in out  # сам хост лишається для діагностики


def test_masks_urlhaus_path_token(monkeypatch):
    monkeypatch.setenv("ABUSECH_AUTH_KEY", "abcdef0123456789abcdef0123456789abcdef0123456789")
    url = "https://urlhaus-api.abuse.ch/v2/files/exports/abcdef0123456789abcdef0123456789abcdef0123456789/recent.json"
    out = sanitize_secrets(url)
    assert "abcdef0123456789abcdef" not in out
    assert "<ABUSECH_AUTH_KEY>" in out


def test_generic_query_params_redacted():
    out = sanitize_secrets("GET https://x.io/search?api_key=abc123def&query=foo")
    assert "abc123def" not in out
    assert "query=foo" in out  # несекретні параметри лишаються


def test_plain_text_unchanged():
    msg = "OTX fetch failed for query UAC-0010: read timeout"
    assert sanitize_secrets(msg) == msg
