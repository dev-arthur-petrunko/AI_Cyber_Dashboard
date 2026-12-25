# Smoke-тести Cyber Sentinel: роутер, безпека, геолокація, парсинг.
# Запуск: python -m pytest tests/ -q
# Мережа НЕ використовується — усе на моках/локальних даних.
import json
from pathlib import Path
from unittest.mock import patch

import pytest

ROOT = Path(__file__).resolve().parent.parent


def test_import_app():
    """Додаток імпортується, роутер реєструється."""
    from app.main import app  # noqa: F401

    assert app.title == "Cyber Sentinel API"


def test_core_routes_registered():
    from app.main import app

    paths = {getattr(r, "path", None) for r in app.routes}
    for p in ["/", "/health", "/stats", "/threats", "/sources", "/threat-actors"]:
        assert p in paths, f"route {p} missing"


def test_health_endpoint():
    from fastapi.testclient import TestClient

    from app.main import app

    client = TestClient(app, raise_server_exceptions=False)
    # startup не чіпає мережу (лише старт фонових планувальників)
    with client:
        resp = client.get("/health")
    assert resp.status_code == 200
    assert resp.json()["status"] == "ok"


def test_admin_disabled_without_key(monkeypatch):
    """Без ADMIN_API_KEY адмін-роути вимкнені (503), а не відкриті."""
    from fastapi import HTTPException

    from app.security import require_admin

    monkeypatch.setenv("ADMIN_API_KEY", "")
    with pytest.raises(HTTPException) as ei:
        require_admin(x_admin_key="anything")
    assert ei.value.status_code == 503


def test_admin_rejects_wrong_key(monkeypatch):
    from fastapi import HTTPException

    from app.security import require_admin

    monkeypatch.setenv("ADMIN_API_KEY", "correct-key")
    with pytest.raises(HTTPException) as ei:
        require_admin(x_admin_key="wrong")
    assert ei.value.status_code == 401
    # правильний ключ — без винятку
    require_admin(x_admin_key="correct-key")


def test_rate_limiter_allows_then_blocks():
    from app.security import _MemoryRateLimiter

    rl = _MemoryRateLimiter(limit=3, window=60.0)
    assert all(rl.allow("1.2.3.4") for _ in range(3))
    assert rl.allow("1.2.3.4") is False
    assert rl.allow("5.6.7.8") is True  # інший ключ — окремий лічильник


def test_prefetch_countries_batches(monkeypatch):
    """prefetch_countries: кешує результати batch-запиту (100 IP / запит)."""
    from app import geoip

    posts = []

    class _Resp:
        def json(self):
            return [{"query": ip, "status": "success", "countryCode": "DE"}
                    for ip in posts[-1]]

    def _post(url, json=None, **kw):
        posts.append(list(json))
        return _Resp()

    monkeypatch.setattr(geoip, "_cache", {})
    monkeypatch.setattr(geoip.requests, "post", _post)
    monkeypatch.setattr(geoip, "_save_cache", lambda: None)
    monkeypatch.setattr(geoip, "_throttle", lambda: None)

    ips = [f"10.0.{i // 256}.{i % 256}" for i in range(250)]
    geoip.prefetch_countries(ips)

    assert len(posts) == 3  # 100 + 100 + 50 → 3 batch-запити, не 250
    # усі IP потрапили в кеш → поодинокий lookup без мережі
    assert geoip.country_for_ip("10.0.0.0") == "DE"
    assert len(posts) == 3  # нових запитів не було


def test_sources_status_json_valid():
    """Каталог джерел — валідний JSON з потрібними секціями."""
    data = json.loads((ROOT / "data" / "sources_status.json").read_text("utf-8"))
    for section in ["integrated_ua", "world_sources", "cert_international_new", "ioc_sources"]:
        assert section in data
    # усі картки мають ім'я та статус
    def walk(o):
        if isinstance(o, list):
            for v in o:
                walk(v)
        elif isinstance(o, dict):
            if "name" in o and "status" in o:
                assert o["status"] in {
                    "active", "planned", "partial", "info", "monitoring_only",
                    "needs_setup", "ready",
                }, f"unknown status {o['status']} for {o['name']}"
            for v in o.values():
                walk(v)
    walk(data)


def test_singcert_title_selector_parses_10():
    """Регресія: title-селектор SingCERT без h3 має знаходити 10/10."""
    from bs4 import BeautifulSoup

    # спрощена копія реальної розмітки (span НЕ під h3)
    spans = "".join(
        f'<div class="flex w-full flex-col gap-0">'
        f'<a href="/alerts-and-advisories/alerts/al-2026-{i}/">'
        f'<span class="line-clamp-3" title="Advisory {i}">Advisory {i}</span>'
        f"</a></div>"
        for i in range(10)
    )
    soup = BeautifulSoup(f"<html><body>{spans}</body></html>", "html.parser")
    items = soup.select(
        'div.flex.w-full.flex-col.gap-0 a[href*="/alerts-and-advisories/alerts/"]'
    )
    titles = []
    for item in items:
        t = item.select_one("span.line-clamp-3")
        if t:
            titles.append((t.get("title") or t.get_text(strip=True)).strip())
    assert len(items) == 10
    assert len(titles) == 10


def test_et_collector_parses_ip_lines():
    """ET Compromised: чистить коментарі, дедуплікує, батчить гео до циклу."""
    from unittest.mock import MagicMock

    with patch("app.collectors.blocklists._get_text") as g:
        g.return_value = "# generated\n1.2.3.4\n5.6.7.8\n1.2.3.4\n\n"
        with patch("app.collectors.blocklists.prefetch_countries") as pf, \
                patch("app.collectors.blocklists._geo_for_ip", return_value=[]):
            from app.collectors.blocklists import ETCompromisedCollector

            threats = ETCompromisedCollector().fetch()
    assert len(threats) == 2  # дубль відкинуто
    pf.assert_called_once()
    assert sorted(pf.call_args[0][0]) == ["1.2.3.4", "5.6.7.8"]
    assert all(t.external_id.startswith("et-comp-") for t in threats)


def test_env_example_has_all_required_keys():
    """.env.example документує всі змінні, які читає код."""
    example = (ROOT / ".env.example").read_text("utf-8", errors="replace")
    required = [
        "ADMIN_API_KEY", "ENABLE_API_DOCS", "RATE_LIMIT_PER_MIN",
        "GITHUB_TOKEN", "GROQ_API_KEY", "NVD_API_KEY",
    ]
    for key in required:
        assert f"{key}=" in example, f"{key} missing in .env.example"
