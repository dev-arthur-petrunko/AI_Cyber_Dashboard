"use client";

// Верхня панель навігації (ТЗ: бічного меню більше немає).
// - Назви «CYBER SENTINEL» у меню НЕМАЄ (логотип лише на головній) — за вимогою.
// - Пункти меню: активний підкреслюється білою лінією 2px, що ПЛАВНО переїжджає
//   (transform: translateX + width, transition 250ms cubic-bezier(0.23,1,0.32,1)).
// - Другий рядок (якщо є дані): «74 із 93 джерел · оновлено … · System Online ·
//   Синхронізовано … · N записів у базі» — статус у меню, як просив користувач.
// - < 1100px частина пунктів ховається у випадаюче «Ще ▾»; < 768px — бургер
//   з повноекранним меню (анімація появи).
// - Справа: LanguageToggle, ThemeToggle, actions сторінки (кнопку ⟳ прибрано).

import { ReactNode, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslation } from "./LanguageContext";
import { LanguageToggle } from "./LanguageToggle";
import { ThemeToggle } from "./ThemeToggle";

type NavItem = { href: string; label: string };

/** Порядок пунктів — як у ТЗ. Кількість видимих пунктів залежить від ширини. */
const VISIBLE_WIDE = 8; // ≥ 1440px
const VISIBLE_MEDIUM = 6; // 1100–1439px: два останні пункти — у «Ще ▾»

export function TopNav({
  actions,
  subtitle,
  meta,
}: {
  actions?: ReactNode;
  /** Статусний рядок (джерела/оновлення) — другий ряд меню. */
  subtitle?: ReactNode;
  /** Друга частина статусу (синхронізація/записи). */
  meta?: ReactNode;
}) {
  const { t } = useTranslation();
  const pathname = usePathname();
  const navRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [width, setWidth] = useState(1440);
  // (старий індикатор-підкреслення прибрано: активний пункт — світла пилюля)

  const items: NavItem[] = [
    { href: "/", label: t.nav.dashboard },
    { href: "/ai", label: t.nav.aiAnalysis },
    { href: "/ddos", label: t.nav.ddosShort },
    { href: "/phishing", label: t.nav.phishing },
    { href: "/records", label: t.nav.recordsShort },
    { href: "/sources", label: t.header.sources },
    { href: "/updates", label: t.nav.updates },
    { href: "/support", label: t.nav.support },
  ];

  const visibleCount = width >= 1440 ? VISIBLE_WIDE : width >= 1100 ? VISIBLE_MEDIUM : width >= 768 ? 0 : 0;
  const visible = visibleCount > 0 ? items.slice(0, visibleCount) : [];
  const overflow = visibleCount > 0 ? items.slice(visibleCount) : items;

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);


  // Ширина в'юпорта (для брейкпоінтів ТЗ 1100/768)
  useEffect(() => {
    const onResize = () => setWidth(window.innerWidth);
    onResize();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // (вимірювання індикатора підкреслення прибрано — активний пункт: пилюля)

  // Закриття випадайки «Ще» кліком поза
  useEffect(() => {
    if (!moreOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (!navRef.current?.contains(e.target as Node)) setMoreOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [moreOpen]);

  // Закриття мобільного меню при зміні маршруту
  useEffect(() => setMobileOpen(false), [pathname]);

  return (
    <header
      className="sticky top-0 z-30"
      style={{ background: "transparent" }}
    >
      {/* ── Меню-пилюля (макет Aurora): висота 58px, radius 30px, активний
          пункт — світла пилюля з темним текстом. Усі функції збережені:
          мова, тема, статус, записи, «Ще ▾», бургер. ── */}
      <div
        className="mx-auto mt-3 flex h-[58px] max-w-[1600px] items-center gap-2 rounded-[30px] border border-border px-3 sm:px-4 lg:px-6"
        style={{
          background: "color-mix(in srgb, var(--card) 82%, transparent)",
          backdropFilter: "blur(16px) saturate(140%)",
          WebkitBackdropFilter: "blur(16px) saturate(140%)",
          boxShadow: "inset 0 1px 0 rgb(255 255 255 / 0.10)",
        }}
      >
        {/* ── Пункти меню (десктоп ≥ 768px) ─────────────────────── */}
        {width >= 768 && (
          <nav ref={navRef} className="relative min-w-0 flex-1 md:block" aria-label="Main">
            <div ref={listRef} className="relative flex items-center gap-1 overflow-x-auto scrollbar-thin">
              {visible.map((item, i) => {
                const active = isActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    data-nav
                    aria-current={active ? "page" : undefined}
                    className={`group relative whitespace-nowrap rounded-full px-4 py-2 text-[13px] font-semibold tracking-wide transition-all duration-200 ${
                      active
                        ? "bg-text-primary text-bg shadow-[0_0_16px_color-mix(in_srgb,var(--accent)_35%,transparent)]"
                        : "text-text-secondary hover:text-text-primary"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}

              {/* Що не влізе — у випадаюче «Ще ▾» (тільки 1100–1439px) */}
              {overflow.length > 0 && visibleCount > 0 && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setMoreOpen((o) => !o)}
                    className={`whitespace-nowrap rounded-md px-2.5 py-1.5 text-[13px] font-medium transition-colors ${
                      moreOpen || overflow.some((i) => isActive(i.href))
                        ? "text-text-primary"
                        : "text-text-secondary hover:text-text-primary"
                    }`}
                    aria-expanded={moreOpen}
                  >
                    {t.nav.more} ▾
                  </button>
                  {moreOpen && (
                    <div className="absolute left-0 top-full z-40 mt-1 min-w-[160px] animate-scale-in rounded-lg border border-border bg-panel-raised p-1 shadow-xl">
                      {overflow.map((item) => (
                        <Link
                          key={item.href}
                          href={item.href}
                          onClick={() => {
                            setMoreOpen(false);
                          }}
                          className={`block rounded-md px-3 py-2 text-[13px] font-medium transition-colors ${
                            isActive(item.href)
                              ? "bg-panel text-text-primary"
                              : "text-text-secondary hover:bg-panel hover:text-text-primary"
                          }`}
                        >
                          {item.label}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Активний пункт — світла пилюля (макет Aurora) */}
            </div>
          </nav>
        )}

        {/* ── Мобільний бургер (< 768px) ─────────────────────────── */}
        {width < 768 && (
          <button
            type="button"
            onClick={() => setMobileOpen((o) => !o)}
            className="flex h-9 w-9 items-center justify-center rounded-md text-text-secondary transition-colors hover:bg-panel-raised hover:text-text-primary"
            aria-label="Menu"
            aria-expanded={mobileOpen}
          >
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              {mobileOpen ? (
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              ) : (
                <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" />
              )}
            </svg>
          </button>
        )}

        <div className="ml-auto flex flex-shrink-0 items-center gap-1.5 sm:gap-2">
          {/* Кількість записів — у правому куті меню (вимога користувача) */}
          {meta && (
            <span
              className="hidden whitespace-nowrap rounded-md border border-border bg-panel-raised px-2 py-1 font-mono text-[10px] font-semibold tracking-wide text-text-secondary sm:inline-block"
              title={String(t.header.records)}
            >
              {meta}
            </span>
          )}
          <LanguageToggle />
          <ThemeToggle />
          {actions}
        </div>
      </div>

      {/* ── Статусний рядок під заголовком (макет Aurora): mono 12px,
          «74 із 93 джерел · оновлено … · System Online» (живий колір --online) ── */}
      {subtitle && (
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-center gap-x-3 gap-y-1 px-3 pb-1 pt-2 font-mono text-xs uppercase tracking-wide text-text-muted sm:px-4 lg:px-6">
          <span className="whitespace-nowrap">{subtitle}</span>
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap" style={{ color: "var(--online)" }}>
            <span
              className="h-2 w-2 animate-pulse rounded-full"
              style={{ background: "var(--online)", boxShadow: "0 0 10px var(--online)" }}
            />
            System Online
          </span>
        </div>
      )}

      {/* ── Мобільне меню на весь екран (анімація появи) ──────────── */}
      {mobileOpen && width < 768 && (
        <div className="fixed inset-x-0 bottom-0 top-14 z-40 animate-slide-up-fade overflow-y-auto border-t border-border" style={{ background: "var(--panel-card)", backdropFilter: "blur(14px)" }}>
          <nav className="mx-auto flex max-w-[1600px] flex-col gap-1 p-4" aria-label="Mobile">
            {items.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center rounded-lg px-4 py-3.5 text-base font-semibold transition-colors ${
                  isActive(item.href)
                    ? "bg-panel-raised text-text-primary"
                    : "text-text-secondary hover:text-text-primary"
                }`}
                aria-current={isActive(item.href) ? "page" : undefined}
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </div>
      )}
    </header>
  );
}
