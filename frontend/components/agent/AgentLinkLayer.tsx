"use client";

// Шар кабелів «агент-ноутбук → картка дашборда» (ТЗ 4.1.3).
// - fixed на весь екран, pointer-events: НЕМАЄ (кліки проходять скрізь),
//   z-index 20 (над контентом, НИЖЧЕ topbar z-30);
// - приймає якір (екран ноутбука від <Agent laptop onLaptopAnchor=…>)
//   і малює криву Безье до data-agent-target картки;
// - лінія «малюється» stroke-dasharray 450 мс, далі нею бігають 3 пакети
//   даних; картка підсвічується (outline) і показує «ANALYZING…» (i18n, 5 мов);
// - уся геометрія (лінія, пакети, рамка картки, мітка) перераховується в одному
//   rAF-циклі аж до завершення сцени — кабель «тягнеться» за скролом/ресайзом.

import { useEffect, useRef, useState } from "react";
import { useTranslation } from "../LanguageContext";

export function AgentLinkLayer({
  anchor,
  targetSelector,
}: {
  /** Екран ноутбука (viewport) або null — сцену завершено. */
  anchor: { x: number; y: number } | null;
  /** Селектор карток-цілей, напр. "[data-agent-target]". */
  targetSelector: string;
}) {
  const { t } = useTranslation();
  const pathRef = useRef<SVGPathElement>(null);
  const packetsRef = useRef<SVGCircleElement[]>([]);
  const ringRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const [targetEl, setTargetEl] = useState<Element | null>(null);

  const analyzing = (t.sections as Record<string, string> | undefined)?.analizing ?? "ANALYZING…";

  // ── Вибір найближчої ВИМІРЮВАНОЇ цілі (раз на початок з'єднання) ─
  useEffect(() => {
    if (!anchor) { setTargetEl(null); return; }
    const els = Array.from(document.querySelectorAll(targetSelector));
    let best: Element | null = null;
    let bestD = Infinity;
    for (const el of els) {
      const r = el.getBoundingClientRect();
      if (r.width < 40 || r.height < 30) continue;
      if (r.bottom < 0 || r.top > innerHeight) continue; // поза екраном
      const cx = r.left + Math.min(r.width, 320) / 2;
      const d = (cx - anchor.x) ** 2 + (r.top - anchor.y) ** 2;
      if (d < bestD) { bestD = d; best = el; }
    }
    setTargetEl(best);
    return () => setTargetEl(null);
  }, [anchor, targetSelector]);

  // ── Малювання кривої + анімація (один rAF на кадр, до кінця сцени) ──
  useEffect(() => {
    if (!anchor || !targetEl || !pathRef.current) return;
    const path = pathRef.current;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let raf = 0;
    let start = 0;

    const paint = (now: number) => {
      if (!start) start = now;
      const r = targetEl.getBoundingClientRect();
      // найближча точка на лівому/верхньому краю картки
      const tx = r.left + Math.min(r.width, 320) / 2;
      const ty = r.top + 6;
      const mx = (anchor.x + tx) / 2;
      const my = Math.min(anchor.y, ty) - 40; // дуга вгору
      path.setAttribute("d", `M ${anchor.x} ${anchor.y} Q ${mx} ${my} ${tx} ${ty}`);

      if (reduce) {
        path.style.strokeDasharray = "none";
        path.style.strokeDashoffset = "0";
      } else {
        const L = path.getTotalLength();
        const draw = Math.min(1, (now - start) / 300); // кабель малюється 300 мс (було 450)
        path.style.strokeDasharray = String(L);
        path.style.strokeDashoffset = String(L * (1 - draw));
        // пакети даних уздовж шляху
        const p1 = ((now - start) % 900) / 900;
        packetsRef.current.forEach((c, i) => {
          if (!c) return;
          const pp = (p1 + i * 0.33) % 1;
          const pt = path.getPointAtLength(L * pp);
          c.setAttribute("cx", String(pt.x));
          c.setAttribute("cy", String(pt.y));
          c.setAttribute("opacity", draw > 0.95 ? "0.9" : "0");
        });
      }

      // рамка картки-цілі + мітка «ANALYZING…» (та сама геометрія, що й у кривої)
      if (ringRef.current) {
        ringRef.current.style.left = `${r.left - 2}px`;
        ringRef.current.style.top = `${r.top - 2}px`;
        ringRef.current.style.width = `${Math.min(r.width, 324)}px`;
        ringRef.current.style.height = `${r.height}px`;
      }
      if (labelRef.current) {
        labelRef.current.style.left = `${Math.min(tx + 8, innerWidth - 110)}px`;
        labelRef.current.style.top = `${Math.max(ty - 22, 4)}px`;
      }

      if (!reduce) raf = requestAnimationFrame(paint);
    };
    raf = requestAnimationFrame(paint);

    // reduced-motion: кадр малюється один раз, але геометрія оновлюється на
    // скрол/ресайз, щоб рамка не «відставала» від картки
    const onScrollOrResize = () => { if (reduce) paint(performance.now()); };
    window.addEventListener("scroll", onScrollOrResize, { passive: true });
    window.addEventListener("resize", onScrollOrResize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScrollOrResize);
      window.removeEventListener("resize", onScrollOrResize);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anchor, targetEl]);

  if (!anchor || !targetEl) return null;

  // Стартова геометрія для першого кадру (rAF оновить її далі щокадрово)
  const init = targetEl.getBoundingClientRect();

  return (
    <div className="pointer-events-none fixed inset-0 z-20" aria-hidden="true">
      <svg className="h-full w-full">
        <path
          ref={pathRef}
          fill="none"
          stroke="rgba(255,255,255,0.5)"
          strokeWidth={1.5}
          strokeLinecap="round"
        />
        {[0, 1, 2].map((i) => (
          <circle
            key={i}
            ref={(el) => { if (el) packetsRef.current[i] = el; }}
            r={2}
            fill="#FFFFFF"
            opacity={0}
          />
        ))}
      </svg>

      {/* Підсвітка картки-цілі */}
      <div
        ref={ringRef}
        className="agent-analyzing-ring"
        style={{
          position: "fixed",
          left: init.left - 2,
          top: init.top - 2,
          width: Math.min(init.width, 324),
          height: init.height,
          outline: "1px solid rgba(255,255,255,0.85)",
          outlineOffset: "2px",
          borderRadius: 14,
          pointerEvents: "none",
        }}
      />
      <div
        ref={labelRef}
        className="fixed font-mono text-[9px] uppercase tracking-[0.18em]"
        style={{
          left: init.left + Math.min(init.width, 320) / 2 + 8,
          top: Math.max(init.top + 6 - 22, 4),
          color: "#FFFFFF",
          background: "rgba(10,10,10,0.85)",
          border: "1px solid rgba(255,255,255,0.35)",
          borderRadius: 6,
          padding: "2px 6px",
          pointerEvents: "none",
        }}
      >
        {analyzing}
      </div>

      <style>{`
        @keyframes agent-ring-pulse {
          0%, 100% { opacity: 0.45; }
          50% { opacity: 1; }
        }
        .agent-analyzing-ring { animation: agent-ring-pulse 1.1s ease-in-out infinite; }
        @media (prefers-reduced-motion: reduce) {
          .agent-analyzing-ring { animation: none; opacity: 1; }
        }
      `}</style>
    </div>
  );
}
