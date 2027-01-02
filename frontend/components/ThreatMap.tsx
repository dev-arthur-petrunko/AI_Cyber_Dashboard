"use client";

// Мапа загроз: 3D-планета (ортографічна проєкція d3-geo) з даними ЗАГРОЗ
// + DDoS-індикатори. Хороплет за кількістю загроз на країну, пульсуючі
// маркери топ-країн, авто-обертання та drag-взаємодія — як на DDoS-мапі.
// Підтримує синхронний highlight з TopCountriesPanel через selectedCountry.

import { useEffect, useMemo, useRef, useState } from "react";
import {
  geoDistance,
  geoGraticule10,
  geoOrthographic,
  geoPath,
} from "d3-geo";
import type { GeoPermissibleObjects } from "d3-geo";
import { useTranslation } from "./LanguageContext";
import { COUNTRY_TO_ISO } from "@/lib/countries";
import { CENTROIDS, countryFeatures, mulberry32 } from "@/lib/worldGeo";

type MapDatum = { country: string; value: number };
type Rot = { lambda: number; phi: number };

export function ThreatMap({
  byCountry,
  selectedCountry,
  onCountrySelect,
}: {
  byCountry: { country: string; count: number }[];
  selectedCountry: string | null;
  onCountrySelect: (code: string | null) => void;
}) {
  const [isDark, setIsDark] = useState(false);
  const { t } = useTranslation();

  useEffect(() => {
    setIsDark(document.documentElement.classList.contains("dark"));
    const observer = new MutationObserver(() =>
      setIsDark(document.documentElement.classList.contains("dark"))
    );
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);

  const data = useMemo<MapDatum[]>(() => {
    const counts = new Map<string, number>();
    byCountry.forEach(({ country, count }) => {
      const iso = COUNTRY_TO_ISO[country];
      if (iso) counts.set(iso, (counts.get(iso) ?? 0) + count);
    });
    return Array.from(counts.entries())
      .map(([country, value]) => ({ country, value }))
      .sort((a, b) => b.value - a.value);
  }, [byCountry]);

  const topCountries = data.slice(0, 12);
  const maxValue = Math.max(1, ...data.map((d) => d.value));

  // Aurora: суходіл — var(--land), акцентна шкала через color-mix (без хардкоду)
  const baseFill = "color-mix(in srgb, var(--land) 30%, var(--ocean))";
  const scaleFill = (value: number) => {
    const ratio = 0.25 + 0.75 * (value / maxValue);
    const landPct = Math.round(100 - 80 * ratio); // більше загроз → більше акценту
    return `color-mix(in srgb, var(--land) ${landPct}%, var(--accent))`;
  };

  const countryNames = t.map.countries as Record<string, string>;

  const valueMap = useMemo(
    () => new Map(data.map((d) => [d.country, d.value])),
    [data]
  );

  return (
    <div className="w-full">
      <ThreatGlobe
        valueMap={valueMap}
        top={topCountries}
        selected={selectedCountry}
        isDark={isDark}
        baseFill={baseFill}
        scaleFill={scaleFill}
        countryNames={countryNames}
        onSelect={onCountrySelect}
      />
      {/* Список «країни + кількість атак» під планетою прибрано (ТЗ 26.12.2026):
          та сама інформація є в окні «Топ країн-цілей» праворуч (з підсвіткою
          мапи при наведенні) і в блоці «Країни: джерела та цілі» нижче. */}

      {/* Невидимий плейсхолдер рядка атрибуції DDoS («Дані: Cloudflare Radar…»,
          ~27px): у режимі загроз його немає, тож без плейсхолдера центральна
          колонка «стрибала» би на 27px при перемиканні вкладок (ТЗ 29.12.2026). */}
      <p className="mt-3 h-[14px]" aria-hidden="true"> </p>
    </div>
  );
}

/* ─── Планета загроз ───────────────────────────────────────────── */

function ThreatGlobe({
  valueMap,
  top,
  selected,
  isDark,
  baseFill,
  scaleFill,
  countryNames,
  onSelect,
}: {
  valueMap: Map<string, number>;
  top: MapDatum[];
  selected: string | null;
  isDark: boolean;
  baseFill: string;
  scaleFill: (v: number) => string;
  countryNames: Record<string, string>;
  onSelect: (code: string | null) => void;
}) {
  const D = 400; // діаметр планети (як у компактного DDoS-глобуса)

  const features = useMemo(() => countryFeatures(), []);
  const graticule = useMemo(() => geoGraticule10(), []);
  const sphere = useMemo(() => ({ type: "Sphere" }) as GeoPermissibleObjects, []);
  const projection = useMemo(() => geoOrthographic().clipAngle(90), []);

  /* Стан обертання + drag-взаємодія (початковий центр — Європа/Україна).
     rAF оновлює кожен кадр (60 fps), з плавним розгоном після drag.
     ?norotate=1 — тестовий режим без авто-обертання (детерміновані скриншоти). */
  const [norotate] = useState(
    () => typeof window !== "undefined" && new URLSearchParams(window.location.search).has("norotate")
  );
  const rotRef = useRef<Rot>({ lambda: -30, phi: -16 });
  const [rot, setRot] = useState<Rot>(rotRef.current);
  const dragRef = useRef<{ x: number; y: number; rot: Rot } | null>(null);
  const lastInteractRef = useRef(0);
  const reducedMotion = useRef(false);

  useEffect(() => {
    reducedMotion.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }, []);

  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    // Момент відновлення автоповороту (для плавного розгону після drag/паузи).
    let resumedAt = 0;
    let acc = 0; // накопичувач часу → оновлення стану раз на 100 мс
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (dragRef.current || reducedMotion.current || norotate) {
        last = now;
        resumedAt = 0;
        acc = 0;
        return;
      }
      if (now - lastInteractRef.current < 3500) {
        last = now;
        resumedAt = 0;
        acc = 0;
        return;
      }
      const dt = now - last;
      last = now;
      acc += dt;
      if (acc < 100) return; // мікрофікс лагів: setRot раз на 100 мс, не 60×/с
      acc = 0;
      if (!resumedAt) resumedAt = now;
      // Плавний старт: повна швидкість за ~700 мс після відновлення,
      // щоб куля не «ривалась» з місця після відпускання або паузи.
      const ramp = Math.min(1, (now - resumedAt) / 700);
      const eased = ramp * ramp * (3 - 2 * ramp); // smoothstep
      rotRef.current = {
        ...rotRef.current,
        lambda: rotRef.current.lambda + dt * 0.0014 * eased,
      };
      setRot(rotRef.current);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    dragRef.current = { x: e.clientX, y: e.clientY, rot: rotRef.current };
    lastInteractRef.current = performance.now();
    (e.target as Element).setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const d = dragRef.current;
    if (!d) return;
    lastInteractRef.current = performance.now();
    const next = {
      lambda: d.rot.lambda + (e.clientX - d.x) * 0.28,
      phi: Math.max(-55, Math.min(25, d.rot.phi - (e.clientY - d.y) * 0.18)),
    };
    rotRef.current = next;
    setRot(next);
  };
  const endDrag = () => {
    dragRef.current = null;
    lastInteractRef.current = performance.now();
  };

  /* Проєкція під поточний кадр */
  projection.fitExtent([[4, 4], [D - 4, D - 4]], sphere);
  projection.rotate([rot.lambda, rot.phi, 0]);
  const pathGen = geoPath(projection);

  const center: [number, number] = [-rot.lambda, -rot.phi];
  const isVisible = (ll: [number, number]) => geoDistance(ll, center) < Math.PI / 2 - 0.02;

  /* Маркери топ-8 країн */
  const markerList = useMemo(
    () =>
      top.slice(0, 8).flatMap((d) => {
        const c = CENTROIDS[d.country];
        return c ? [{ iso2: d.country, ll: [c[1], c[0]] as [number, number], value: d.value }] : [];
      }),
    [top]
  );

  /* Зорі на фоні (детерміновані, щоб SSR/CSR збігалися) */
  const stars = useMemo(() => {
    const rnd = mulberry32(20260823);
    return Array.from({ length: 60 }, () => ({
      x: rnd() * D,
      y: rnd() * D,
      r: 0.4 + rnd() * 0.9,
      o: 0.15 + rnd() * 0.4,
    }));
  }, [D]);

  // Aurora: океан — var(--ocean), межа/сітка — токени теми
  const oceanInner = isDark ? "var(--ocean)" : "#EDF2F7";
  const oceanOuter = isDark
    ? "color-mix(in srgb, var(--ocean) 55%, #000000)"
    : "#DDE5EE";
  const borderColor = isDark
    ? "color-mix(in srgb, var(--accent) 35%, transparent)"
    : "rgba(255,255,255,0.85)";
  const gridStroke = isDark
    ? "color-mix(in srgb, var(--accent) 14%, transparent)"
    : "rgba(100,116,139,0.18)";

  return (
    <div className="mx-auto flex w-full max-w-[400px] justify-center">
      <svg
        viewBox={`0 0 ${D} ${D}`}
        width="100%"
        style={{ margin: "0 auto", display: "block", touchAction: "pan-y" }}
        role="img"
        aria-label="Threat planet"
        className={`first-screen-planet ${dragRef.current ? "cursor-grabbing" : "cursor-grab"}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onPointerLeave={endDrag}
      >
        <defs>
          <radialGradient id="threatOcean" cx="38%" cy="32%" r="75%">
            <stop offset="0%" stopColor={oceanInner} />
            <stop offset="100%" stopColor={oceanOuter} />
          </radialGradient>
          <radialGradient id="threatAtmo" cx="50%" cy="50%" r="50%">
            <stop offset="82%" stopColor="rgba(255,255,255,0)" />
            <stop offset="97%" stopColor={isDark ? "rgba(255,255,255,0.18)" : "rgba(0,0,0,0.12)"} />
            <stop offset="100%" stopColor="rgba(255,255,255,0)" />
          </radialGradient>
          <filter id="threatGlow" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="2.2" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Зорі */}
        {stars.map((s, i) => (
          <circle key={`st${i}`} cx={s.x} cy={s.y} r={s.r} fill={isDark ? "#94A3B8" : "#64748B"} opacity={s.o} />
        ))}

        {/* Атмосфера + океан */}
        <circle cx={D / 2} cy={D / 2} r={D / 2} fill="url(#threatAtmo)" />
        <circle cx={D / 2} cy={D / 2} r={D / 2 - 2} fill="url(#threatOcean)" stroke={borderColor} strokeWidth={1} />

        {/* Сітка меридіанів/паралелей */}
        <path d={pathGen(graticule as GeoPermissibleObjects) ?? ""} fill="none" stroke={gridStroke} strokeWidth={0.5} />

        {/* Країни: хороплет за кількістю загроз */}
        {features.map(({ f, iso2 }, i) => {
          const value = valueMap.get(iso2);
          const isActive = !!iso2 && iso2 === selected;
          let fill = baseFill;
          if (value !== undefined) fill = scaleFill(value);
          return (
            <path
              key={`${f.id ?? "noid"}-${i}`}
              data-iso={iso2 || undefined}
              d={pathGen(f as GeoPermissibleObjects) ?? ""}
              fill={isActive ? "var(--text)" : fill}
              stroke={isActive ? "var(--accent)" : borderColor}
              strokeWidth={isActive ? 1.4 : 0.4}
              cursor={iso2 ? "pointer" : "default"}
              filter={isActive ? "url(#threatGlow)" : undefined}
              onClick={
                iso2
                  ? () => onSelect(iso2 === selected ? null : iso2)
                  : undefined
              }
            >
              <title>
                {countryNames[iso2] ?? iso2}
                {value !== undefined ? `: ${value}` : ""}
              </title>
            </path>
          );
        })}

        {/* Маркери топ-країн: кільце-пульс 2.4 с (Aurora, макет) + ціль */}
        {markerList.map((m, rank) => {
          if (!isVisible(m.ll)) return null;
          const p = projection(m.ll);
          if (!p) return null;
          // Радіус маркера: повільніше зростання + жорстке обмеження зверху,
          // бо на "Шкідливій інфраструктурі" топ-країни (великі значення)
          // створювали непропорційно великі круги поверх карти.
          const r = Math.min(7, 1.6 + Math.sqrt(m.value) * 0.45);
          const color = scaleFill(m.value);
          const pulse = rank < 3;
          return (
            <g key={`mk${m.iso2}`}>
              {pulse && (
                <circle
                  className="aurora-pulse-ring"
                  cx={p[0]}
                  cy={p[1]}
                  r={r}
                  fill="none"
                  stroke="var(--critical)"
                  strokeWidth={2}
                  style={{ animationDelay: `${rank * 0.8}s` }}
                />
              )}
              <circle cx={p[0]} cy={p[1]} r={r} fill={color} stroke={isDark ? "var(--ocean)" : "#FFFFFF"} strokeWidth={0.8} className="pointer-events-none">
                <title>{`${countryNames[m.iso2] ?? m.iso2}: ${m.value}`}</title>
              </circle>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
