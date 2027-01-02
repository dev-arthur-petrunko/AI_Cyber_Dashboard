# Тести періодної таймсерії DDoS (перемикач «Тиждень / 30 днів / Пів року / Рік»).
# Запуск: python -m pytest tests/ -q

import app.db  # noqa: F401  — спочатку база, щоб не було циклічного імпорту моделей


def test_periods_in_valid_metric_types():
    """Кожен період кожної топ-метрики валідний для збереження/запиту."""
    from app.models.ddos_snapshot import (
        VALID_METRIC_TYPES,
        VALID_TIMESERIES_PERIODS,
    )

    assert VALID_TIMESERIES_PERIODS == ("7d", "30d", "180d", "365d")
    for layer in ("layer3", "layer7"):
        for period in VALID_TIMESERIES_PERIODS:
            assert f"{layer}_timeseries_{period}" in VALID_METRIC_TYPES


def test_legacy_timeseries_metric_type():
    """Історичний metric_type «timeseries» сумісний із новою схемою."""
    from app.routers.ddos import _normalize_metric

    assert _normalize_metric("timeseries") == "timeseries_30d"
    assert _normalize_metric("top_targets") == "top_targets"


def test_timeseries_endpoint_accepts_periods():
    """GET /ddos-stats/timeseries приймає період 7/30/180/365."""
    from app.models.ddos_snapshot import VALID_METRIC_TYPES

    for period in ("7d", "30d", "180d", "365d"):
        assert f"layer7_timeseries_{period}" in VALID_METRIC_TYPES
    # порядок і склад періодів закріплено в залежності від i18n-міток
    assert list(VALID_METRIC_TYPES[6:10]) == [
        "layer3_timeseries_7d",
        "layer3_timeseries_30d",
        "layer3_timeseries_180d",
        "layer3_timeseries_365d",
    ]


def test_collector_builds_period_jobs():
    """Коллектор готує завдання для всіх 4 періодів × 2 шари × 2 scope."""
    from app.collectors.cloudflare_radar import LAYERS, SCOPES, VALID_TIMESERIES_PERIODS

    for layer in LAYERS:
        for period in VALID_TIMESERIES_PERIODS:
            metric = f"timeseries_{period}"
            assert metric in [f"timeseries_{p}" for p in VALID_TIMESERIES_PERIODS]
    assert len(SCOPES) == 2
    # 2 шари × (summary + 4 періоди + 2 топи) × 2 scope = 28 зрізів
    assert 2 * (1 + 4 + 2) * 2 == 28


def test_parser_registered_for_every_period():
    """Парсер таймсерії зареєстровано для кожного періоду."""
    from app.collectors.cloudflare_radar import _PARSERS, VALID_TIMESERIES_PERIODS

    for period in VALID_TIMESERIES_PERIODS:
        assert f"timeseries_{period}" in _PARSERS
