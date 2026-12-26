"use client";

import { useEffect, useState } from "react";
import { useTranslation } from "./LanguageContext";

function gradient(): string {
  // Aurora (спека): топ-вендори — градієнт #5ee7ff → #8f8bff
  return "linear-gradient(90deg, #5ee7ff, #8f8bff)";
}

export function VendorChart({ data, dense = false }: { data: { vendor: string; count: number }[]; dense?: boolean }) {
  const { t } = useTranslation();
  const [animated, setAnimated] = useState(false);
  const [hovered, setHovered] = useState<number | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setAnimated(true), 300);
    return () => clearTimeout(timer);
  }, []);

  if (data.length === 0) {
    return (
      <div className="flex items-center justify-center py-8">
        <p className="text-sm text-text-muted">{t.sections.noThreats}</p>
      </div>
    );
  }

  const maxValue = Math.max(1, ...data.map((d) => d.count));

  return (
    <div className="w-full">
      {/* dense: на всю ширину екрана — 2 колонки, щоб смуги не витягувались у нечитаемі «стіни» */}
      <div className={dense ? "grid grid-cols-1 gap-x-8 gap-y-1.5 lg:grid-cols-2" : "space-y-1.5"}>
        {data.map((d, i) => {
          const pct = (d.count / maxValue) * 100;
          return (
            <div
              key={d.vendor}
              className="group relative flex items-center gap-2"
              onMouseEnter={() => setHovered(i)}
              onMouseLeave={() => setHovered(null)}
            >
              <span className="w-24 flex-shrink-0 truncate text-right text-xs font-medium text-text-secondary">
                {d.vendor}
              </span>
              <div className="h-[14px] flex-1 overflow-hidden rounded-full bg-panel-raised">
                <div
                  className="h-full rounded-full transition-[width] duration-1000 ease-out"
                  style={{
                    width: animated ? `${pct}%` : "0%",
                    background: gradient(),
                  }}
                />
              </div>
              <span className="w-10 flex-shrink-0 text-right font-mono text-xs font-bold text-text-secondary">
                {d.count}
              </span>

              {hovered === i && (
                <div className="pointer-events-none absolute -top-9 right-6 z-10 whitespace-nowrap rounded-lg border border-border bg-panel px-2.5 py-1.5 text-xs shadow-lg">
                  <span className="font-bold text-text-primary">{d.vendor}</span>
                  <span className="ml-1.5 font-mono text-text-secondary">
                    {d.count} · {Math.round(pct)}%
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
