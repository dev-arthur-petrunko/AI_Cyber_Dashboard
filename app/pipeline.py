"""
РўРѕС‡РєР° РІС…РѕРґСѓ РґР»СЏ Р·Р±РѕСЂСѓ РґР°РЅРёС…. Р—Р°РїСѓСЃРєР°С”С‚СЊСЃСЏ Р·Р° СЂРѕР·РєР»Р°РґРѕРј
(GitHub Actions cron, РґРёРІ. .github/workflows/collect.yml) Р°Р±Рѕ РІСЂСѓС‡РЅСѓ:

    python -m app.pipeline

РџСЂРѕРґСѓРєС‚РёРІРЅС–СЃС‚СЊ (12/2026): РјРµСЂРµР¶РµРІС– fetch() РєРѕР»РµРєС‚РѕСЂС–РІ РІРёРєРѕРЅСѓСЋС‚СЊСЃСЏ РџРђР РђР›Р•Р›Р¬РќРћ
(PIPELINE_FETCH_WORKERS РїРѕС‚РѕРєС–РІ, С‚РёРїРѕРІРѕ 6), Р·Р°РїРёСЃ Сѓ Р‘Р” вЂ” РїРѕСЃР»С–РґРѕРІРЅРѕ Сѓ
РіРѕР»РѕРІРЅРѕРјСѓ РїРѕС‚РѕС†С– (SQLAlchemy Session РЅРµ С” РїРѕС‚РѕРєРѕР±РµР·РїРµС‡РЅРёРј). РџСЂРёСЃРєРѕСЂРµРЅРЅСЏ
~3вЂ“5Г—: Р±С–Р»СЊС€С–СЃС‚СЊ С‡Р°СЃСѓ СЂР°РЅС–С€Рµ С–С€Р»Рѕ РЅР° РїРѕСЃР»С–РґРѕРІРЅС– РјРµСЂРµР¶РµРІС– Р·Р°РїРёС‚Рё.
"""
import logging
import os
import time
from concurrent.futures import ThreadPoolExecutor, as_completed

from dotenv import load_dotenv

load_dotenv()
from app.collectors.alienvault_otx import AlienVaultOTXCollector
from app.collectors.blocklists import (
    ETCompromisedCollector,
    FeodoTrackerCollector,
    SpamhausDropCollector,
    SSLBLCollector,
)
from app.collectors.cert_rss import CERT_RSS_CONFIGS, CertRSSCollector
from app.collectors.cert_ua import CertUACollector
from app.collectors.cloudflare_radar import collect as collect_ddos
from app.collectors.ddos_news import get_ddos_news_collectors
from app.collectors.curated import CuratedCollector
from app.collectors.cisa_kev import CISAKEVCollector
from app.collectors.circl_misp import CirclMispCollector
from app.collectors.datasets import collect_datasets
from app.collectors.exploitdb import ExploitDBCollector
from app.collectors.generic_scraper import GenericHTMLCollector
from app.collectors.github_poc import GitHubOrgsCollector, GitHubPoCCollector
from app.collectors.github_advisories import GitHubAdvisoriesCollector
from app.collectors.malwarebazaar import MalwareBazaarCollector
from app.collectors.ncsc_uk import NCSCCollector
from app.collectors.news import NewsCollector
from app.collectors.nvd import NVDCollector
from app.collectors.registry import ALL_SCRAPER_CONFIGS
from app.collectors.rnbo_ua import RNBOCollector
from app.collectors.singcert_sg import SingCERTCollector
from app.collectors.ssscip_ua import SSSCIPCollector
from app.collectors.ssu_ua import SSUCollector
from app.collectors.telegram_channel import TelegramChannelCollector
from app.collectors.threatfox import ThreatFoxCollector
from app.collectors.urlhaus import URLhausCollector
from app.collectors.vendor_intel import VENDOR_INTEL_CONFIGS
from app.collectors.vendor_rss import VendorRSSCollector
from app.collectors.phishtank import PhishTankCollector
from app.collectors.openphish import OpenPhishCollector
from app.collectors.phishstats import PhishStatsCollector
from app.collectors.mitre_attack import MITREAttackCollector
from app.collectors.misp_galaxy import MISPGalaxyCollector
from app.collectors.hibp import HIBPCollector
from app.collectors.virustotal import VirusTotalCollector
from app.collectors.shodan_collector import ShodanCollector
from app.collectors.ofac_sdn import OFACSDNCollector
from app.db import SessionLocal, init_db, now_utc, get_last_fetched, update_last_fetched
from app.enrichment import enrich_epss
from app.http_utils import sanitize_secrets
from app.notifications import notify_n8n
from app.storage import bulk_upsert
from app.storage.phishing_storage import bulk_upsert_phishing

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
logger = logging.getLogger("pipeline")


def _fetch_workers() -> int:
    raw = os.getenv("PIPELINE_FETCH_WORKERS", "6").strip()
    try:
        return max(1, min(16, int(raw or "6")))
    except ValueError:
        return 6

COLLECTORS = [
    # РљСѓСЂР°С‚РѕСЂСЃСЊРєС– Р·Р°РїРёСЃРё (СЂСѓС‡РЅС– РїРѕСЃРёР»Р°РЅРЅСЏ)
    CuratedCollector(),
    # РЈРєСЂР°С—РЅР°
    CertUACollector(),
    *(GenericHTMLCollector(cfg) for cfg in ALL_SCRAPER_CONFIGS),
    RNBOCollector(),
    SSUCollector(),
    SSSCIPCollector(),
    VendorRSSCollector(),
    MalwareBazaarCollector(),
    AlienVaultOTXCollector(),
    # РЎРІС–С‚ вЂ” РІСЂР°Р·Р»РёРІРѕСЃС‚С– С‚Р° РµРєСЃРїР»РѕР№С‚Рё
    NVDCollector(lookback_hours=48),
    CISAKEVCollector(),
    GitHubPoCCollector(lookback_days=7),
    GitHubAdvisoriesCollector(lookback_days=7),
    # Р”Р·РµСЂРєР°Р»Рѕ CSV Exploit-DB РЅР° gitlab РІС–РґСЃС‚Р°С” РІС–Рґ live-Р±Р°Р·Рё РЅР° ~РјС–СЃСЏС†СЊ,
    # С‚РѕРјСѓ РІС–РєРЅРѕ 60 РґРЅС–РІ, Р° РЅРµ 7 вЂ” С–РЅР°РєС€Рµ РєРѕР»РµРєС‚РѕСЂ Р·Р°РІР¶РґРё РїРѕРІРµСЂС‚Р°С” 0.
    ExploitDBCollector(lookback_days=60),
    # РЎРІС–С‚ вЂ” РЅРѕРІРёРЅРё С‚Р° IOC
    NewsCollector(),
    NCSCCollector(),
    # DDoS-РЅРѕРІРёРЅРё (Р·РІС–С‚Рё Р°С‚Р°Рє РІС–Рґ Cloudflare: DDoS/Attacks/Botnet С‚РµРіРё)
    *(get_ddos_news_collectors()),
    # РњС–Р¶РЅР°СЂРѕРґРЅС– РґРµСЂР¶Р°РІРЅС– CERT (RSS Р±РµР· РєР»СЋС‡С–РІ): CCCS Canada, CERT-EU, CERT Polska
    *(CertRSSCollector(cfg) for cfg in CERT_RSS_CONFIGS),
    # Р’РµРЅРґРѕСЂСЃСЊРєС– TI-Р±Р»РѕРіРё С‚Р° PSIRT Р±РµР· С„С–Р»СЊС‚СЂР° Р·Р° РЈРєСЂР°С—РЅРѕСЋ
    *(CertRSSCollector(cfg) for cfg in VENDOR_INTEL_CONFIGS),
    ThreatFoxCollector(),
    URLhausCollector(),
    # Р‘Р»РѕРє-Р»С–СЃС‚Рё С‚Р° IoC-С„С–РґРё Р±РµР· РєР»СЋС‡С–РІ: Feodo, SSLBL, Spamhaus DROP,
    # ET compromised-ips + CIRCL MISP OSINT feed (CERT Р›СЋРєСЃРµРјР±СѓСЂРіСѓ)
    FeodoTrackerCollector(),
    SSLBLCollector(),
    SpamhausDropCollector(),
    ETCompromisedCollector(),
    CirclMispCollector(),
    # Р”РµСЂР¶РЎР¦Р— / Р¦РЈР— РЎС–РЅРіР°РїСѓСЂ (HTML-СЃРєСЂР°РїС–РЅРі) С‚Р° CERT-Bund GitHub
    SingCERTCollector(),
    GitHubOrgsCollector(),
    # РћС„С–С†С–Р№РЅС– Telegram-РєР°РЅР°Р»Рё (РЎР‘РЈ/SSSCIP) вЂ” Р±РµР· С‚РѕРєРµРЅР° РїСЂРѕРїСѓСЃРєР°С”С‚СЊСЃСЏ
    TelegramChannelCollector(),
    # APT-Р°С‚СЂРёР±СѓС†С–СЏ
    MITREAttackCollector(),
    MISPGalaxyCollector(),
    # РЎР°РЅРєС†С–С— РњС–РЅС„С–РЅСѓ РЎРЁРђ (OFAC SDN)
    OFACSDNCollector(),
    # Р’РёС‚РѕРєРё РґР°РЅРёС…
    HIBPCollector(),
    # IoC Р· API
    VirusTotalCollector(),
    ShodanCollector(),
]


def run():
    init_db()
    db = SessionLocal()
    run_start = now_utc()
    summary = {}
    try:
        # --- 1. РњРµСЂРµР¶Р°: fetch() СѓСЃС–С… РєРѕР»РµРєС‚РѕСЂС–РІ РџРђР РђР›Р•Р›Р¬РќРћ -----------------
        workers = _fetch_workers()
        t0 = time.monotonic()
        logger.info("Fetching stage: %d collectors, %d workers", len(COLLECTORS), workers)

        def _safe_fetch(collector):
            """fetch() РѕРґРЅРѕРіРѕ РєРѕР»РµРєС‚РѕСЂР° Сѓ РїРѕС‚РѕС†С–: (collector, threats, err, secs)."""
            start = time.monotonic()
            try:
                return collector, collector.fetch(), None, time.monotonic() - start
            except Exception as e:  # noqa: BLE001 вЂ” РѕРґРёРЅ Р·С–Р№С€РѕРІ РЅРµ Р·СѓРїРёРЅСЏС” С–РЅС€С–
                return collector, None, e, time.monotonic() - start

        # Р—Р±С–СЂ СЂРµР·СѓР»СЊС‚Р°С‚С–РІ РїРѕ РјС–СЂС– РіРѕС‚РѕРІРЅРѕСЃС‚С–: СЃР»Р°Р±РєРёР№ РєРѕР»РµРєС‚РѕСЂ (С‚Р°Р№РјР°СѓС‚ 30 СЃ)
        # РЅРµ Р±Р»РѕРєСѓС” Р·Р°РїРёСЃ СѓР¶Рµ РіРѕС‚РѕРІРёС…. as_completed РїРѕРІРµСЂС‚Р°С” Future Сѓ РїРѕСЂСЏРґРєСѓ
        # Р·Р°РІРµСЂС€РµРЅРЅСЏ, С‚РѕР¶ Р‘Р” РїРёС€РµС‚СЊСЃСЏ, РїРѕРєРё СЂРµС€С‚Р° С‰Рµ С‚СЏРіРЅРµ РґР°РЅС–.
        with ThreadPoolExecutor(max_workers=workers) as pool:
            futures = [pool.submit(_safe_fetch, c) for c in COLLECTORS]
            for fut in as_completed(futures):
                collector, threats, err, secs = fut.result()
                if err is not None:
                    # sanitize_secrets: requests РєР»Р°РґРµ URL Сѓ С‚РµРєСЃС‚ РІРёРєР»СЋС‡РµРЅРЅСЏ,
                    # Р° РґРµСЏРєС– РєР»СЋС‡С– (Shodan/URLhaus) Р¶РёРІСѓС‚СЊ Сѓ URL вЂ” Сѓ summary
                    # С‚Р° n8n-webhook СЃРµРєСЂРµС‚Рё РЅРµ РїРѕС‚СЂР°РїР»СЏСЋС‚СЊ.
                    logger.error(
                        "Collector %s crashed (%.1fs): %s",
                        collector.source_name, secs, sanitize_secrets(err),
                    )
                    summary[collector.source_name] = {"error": sanitize_secrets(err)}
                    continue

                logger.info("Collected %s: %d threats (%.1fs)",
                            collector.source_name, len(threats or []), secs)
                try:
                    # upsert СЃР°Рј РѕРЅРѕРІР»СЋС” С–СЃРЅСѓСЋС‡С– Р·Р°РїРёСЃРё, С‚РѕРјСѓ С„С–Р»СЊС‚СЂР°С†С–СЏ РїРѕ РґР°С‚С–
                    # РЅРµ РїРѕС‚СЂС–Р±РЅР° вЂ” С†Рµ РіР°СЂР°РЅС‚СѓС”, С‰Рѕ РѕРЅРѕРІР»РµРЅРЅСЏ СЃС‚Р°СЂРёС… Р·Р°РїРёСЃС–РІ
                    # (РЅР°РїСЂРёРєР»Р°Рґ, РїРµСЂРµСЃС‡С‘С‚ CVSS Сѓ NVD, РґРѕРґР°РІР°РЅРЅСЏ Сѓ CISA KEV)
                    # РЅРµ Р±СѓРґСѓС‚СЊ РІС‚СЂР°С‡РµРЅС–.
                    result = bulk_upsert(db, threats, batch_size=500)
                    # РћРЅРѕРІР»СЋС”РјРѕ СЃС‚Р°РЅ Р·Р±РёСЂР°РЅРЅСЏ РґР»СЏ С–РЅРєСЂРµРјРµРЅС‚РЅРѕРіРѕ Р·Р°РїСѓСЃРєСѓ РЅР°СЃС‚СѓРїРЅРѕРіРѕ СЂР°Р·Сѓ.
                    update_last_fetched(db, collector.source_name, run_start)
                except Exception as e:
                    # РџС–СЃР»СЏ РїРѕРјРёР»РєРё С‚СЂР°РЅР·Р°РєС†С–С— SQLAlchemy Session РЅРµРїСЂРёРґР°С‚РЅР° РґРѕ
                    # rollback. РџСЂРѕРґРѕРІР¶СѓС”РјРѕ Р·Р±С–СЂ Р· С–РЅС€РёС… РґР¶РµСЂРµР», С‰РѕР± РѕРґРёРЅ Р·Р°РїРёСЃ
                    # С–Р· РїРѕРјРёР»РєРѕСЋ РЅРµ Р·СѓРїРёРЅРёРІ СѓРІРµСЃСЊ pipeline.
                    db.rollback()
                    logger.exception(
                        "Storage for %s crashed: %s",
                        collector.source_name, sanitize_secrets(e),
                    )
                    summary[collector.source_name] = {"error": f"storage: {sanitize_secrets(e)}"}
                    continue
                summary[collector.source_name] = result
                logger.info("%s: %s", collector.source_name, result)

        logger.info(
            "Fetch+store stage finished in %.1fs (was sequential ~540s)",
            time.monotonic() - t0,
        )

        logger.info("Enriching with EPSS scores...")
        try:
            epss_updated = enrich_epss(db)
            summary["epss_enrichment"] = {"updated": epss_updated}
        except Exception as e:
            logger.exception("EPSS enrichment crashed: %s", e)
            summary["epss_enrichment"] = {"error": sanitize_secrets(e)}

        # DDoS-СЃС‚Р°С‚РёСЃС‚РёРєР° Cloudflare Radar (РѕРєСЂРµРјР° С‚Р°Р±Р»РёС†СЏ, Р±РµР· threats).
        # РўРѕР»РµСЂР°РЅС‚РЅРѕ: Р±РµР· С‚РѕРєРµРЅР° Р°Р±Рѕ РїСЂРё РЅРµРґРѕСЃС‚СѓРїРЅРѕСЃС‚С– API РїСЂРѕСЃС‚Рѕ РїСЂРѕРїСѓСЃРєР°С”РјРѕ.
        logger.info("Collecting Cloudflare Radar DDoS stats...")
        try:
            ddos_saved = collect_ddos(db)
            summary["ddos_snapshots"] = {"saved": ddos_saved}
        except Exception as e:
            logger.exception("Cloudflare Radar collection crashed: %s", e)
            summary["ddos_snapshots"] = {"error": sanitize_secrets(e)}

        # Р¤С–С€РёРЅРі (РѕРєСЂРµРјР° С‚Р°Р±Р»РёС†СЏ phishing_urls)
        phishing_collectors = [
            PhishTankCollector(),
            OpenPhishCollector(),
            PhishStatsCollector(),
        ]
        for collector in phishing_collectors:
            logger.info("Running phishing collector: %s", collector.source_name)
            try:
                phishing_records = collector.fetch()
                result = bulk_upsert_phishing(db, phishing_records)
                summary[f"phishing_{collector.source_name}"] = result
                logger.info("%s: %s", collector.source_name, result)
            except Exception as e:
                logger.exception("Phishing collector %s crashed: %s", collector.source_name, e)
                summary[f"phishing_{collector.source_name}"] = {"error": sanitize_secrets(e)}

        # РљР°С‚Р°Р»РѕРі ML-РґР°С‚Р°СЃРµС‚С–РІ DDoS (РѕРєСЂРµРјР° С‚Р°Р±Р»РёС†СЏ, Р±РµР· threats): РјРµС‚Р°РґР°РЅС–
        # + РїРµСЂРµРІС–СЂРєР° РґРѕСЃС‚СѓРїРЅРѕСЃС‚С– СЃС‚РѕСЂС–РЅРѕРє. РўРµР¶ С‚РѕР»РµСЂР°РЅС‚РЅРѕ.
        logger.info("Collecting dataset catalog (DDoS ML datasets)...")
        try:
            datasets_saved = collect_datasets(db)
            summary["datasets_catalog"] = {"saved": datasets_saved}
        except Exception as e:
            logger.exception("Dataset catalog collection crashed: %s", e)
            summary["datasets_catalog"] = {"error": sanitize_secrets(e)}

        notify_n8n(db, run_start, summary)
    finally:
        db.close()

    logger.info("Pipeline finished: %s", summary)
    return summary


if __name__ == "__main__":
    run()
