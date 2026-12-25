"""
requests.get(timeout=X) не захищає від сервера, який «капає» дані
дрібними порціями повільніше ніж X секунд між порціями — таймаут не спрацьовує,
а запит може тягнутися скільки завгодно. Ця функція гарантує реальну
верхню межу на весь запит цілком через окремий потік.

Використовуй замість requests.get(...) у будь-якому колекторі:
    from app.http_utils import hard_timeout_get
    resp = hard_timeout_get(url, params=params, headers=headers, hard_timeout=35)
"""
import logging
import os
import re
from concurrent.futures import ThreadPoolExecutor
from concurrent.futures import TimeoutError as FutureTimeoutError

import requests

logger = logging.getLogger(__name__)

# Змінні, значення яких НІКОЛИ не повинні потрапляти в логи/summary/n8n.
# requests кладе params/URL у текст виключення, тому str(e) для Shodan
# (params={"key": ...}) та URLhaus (ключ у шляху) містив би секрет.
_SECRET_ENV = (
    "ABUSECH_AUTH_KEY",
    "ADMIN_API_KEY",
    "CENSYS_API_SECRET",
    "CLOUDFLARE_RADAR_API_TOKEN",
    "GITHUB_TOKEN",
    "GROQ_API_KEY",
    "GOOGLE_SAFE_BROWSING_KEY",
    "HIBP_API_KEY",
    "NVD_API_KEY",
    "OTX_API_KEY",
    "SHODAN_API_KEY",
    "TELEGRAM_BOT_TOKEN",
    "VIRUSTOTAL_API_KEY",
)

# Загальні патерни ключів у querystring (?key=..., /exports/<token>/ …).
_GENERIC_SECRET_PATTERNS = (
    # (?!<) — не чіпає значення, у яке вже підставлено плейсхолдер "<ENV_NAME>"
    re.compile(r"(?i)\b((?:api[_-]?key|key|token|auth|secret|password|access[_-]?token)=)(?!<)[^&\s\"']+"),
    re.compile(r"(?i)(/exports/)(?!<)[0-9a-fA-F]{16,}"),
)


def sanitize_secrets(message: object) -> str:
    """Текст помилки без секретів: мастує значення env-ключів і key=/token= у URL.

    Замінює самі значення (найнадійніше — ловить ключ у будь-якому місці
    тексту) плюс загальні патерни параметрів. Не є секретом → текст не змінюється.
    """
    text = str(message)
    # Спершу точні значення env (плейсхолдер "<ENV_NAME>" показує, ЯКИЙ саме
    # ключ у тексті), потім загальні патерни параметрів (?key=…, /exports/<t>/…)
    # — вони пропускають уже підставлені плейсхолдери (див. (?!<)).
    for name in _SECRET_ENV:
        value = os.getenv(name, "").strip()
        if len(value) >= 8 and value in text:
            text = text.replace(value, f"<{name}>")
    for pat in _GENERIC_SECRET_PATTERNS:
        text = pat.sub(r"\1<redacted>", text)
    return text


def hard_timeout_get(url: str, hard_timeout: float = 35, **kwargs) -> requests.Response:
    """Як requests.get, але з гарантованою верхньою межею часу.
    Кидає requests.Timeout, якщо не вклалися — ловити так само, як звичайний
    requests.exceptions.Timeout / RequestException."""

    def _do_request():
        return requests.get(url, **kwargs)

    pool = ThreadPoolExecutor(max_workers=1)
    try:
        future = pool.submit(_do_request)
        return future.result(timeout=hard_timeout)
    except FutureTimeoutError:
        raise requests.exceptions.Timeout(
            f"hard_timeout_get: {sanitize_secrets(url)} not completed within {hard_timeout}s"
        )
    finally:
        pool.shutdown(wait=False)
