import React, { useMemo, useState } from "react";
import type { ChamCongRow } from "../types/attendance";
import { type Lang, translations } from "../i18n";

interface PresenceChartProps {
  rows: ChamCongRow[];
  lang: Lang;
}

interface DayPoint {
  date: string;
  presentPct: number;
  onTime: number;
  lateOrEarly: number;
  onLeave: number;
  missingOrAbsent: number;
  total: number;
}

export const PresenceChart: React.FC<PresenceChartProps> = ({ rows, lang }) => {
  const t = translations[lang];
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const points: DayPoint[] = useMemo(() => {
    const map = new Map<string, ChamCongRow[]>();
    for (const r of rows) {
      const list = map.get(r.work_date) ?? [];
      list.push(r);
      map.set(r.work_date, list);
    }

    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, dayRows]) => {
        const onTime = dayRows.filter(
          (r) => r.attendance_status === "PRESENT"
        ).length;
        const lateOrEarly = dayRows.filter((r) =>
          ["LATE", "EARLY_LEAVE", "LATE_AND_EARLY"].includes(
            r.attendance_status
          )
        ).length;
        const onLeave = dayRows.filter(
          (r) => r.attendance_status === "ON_LEAVE"
        ).length;
        const missingOrAbsent = dayRows.filter((r) =>
          ["MISSING_CHECKOUT", "ABSENT"].includes(r.attendance_status)
        ).length;
        const total = dayRows.length;
        const present = onTime + lateOrEarly;
        const presentPct = total > 0 ? Math.round((present / total) * 100) : 0;

        return {
          date,
          presentPct,
          onTime,
          lateOrEarly,
          onLeave,
          missingOrAbsent,
          total,
        };
      });
  }, [rows]);

  const totals = useMemo(() => {
    const onTime = rows.filter((r) => r.attendance_status === "PRESENT").length;
    const lateOrEarly = rows.filter((r) =>
      ["LATE", "EARLY_LEAVE", "LATE_AND_EARLY"].includes(r.attendance_status)
    ).length;
    const onLeave = rows.filter(
      (r) => r.attendance_status === "ON_LEAVE"
    ).length;
    const missingOrAbsent = rows.filter((r) =>
      ["MISSING_CHECKOUT", "ABSENT"].includes(r.attendance_status)
    ).length;
    const total = Math.max(rows.length, 1);
    const avgPresence =
      points.length > 0
        ? (
            points.reduce((acc, p) => acc + p.presentPct, 0) / points.length
          ).toFixed(1)
        : "0.0";

    return { onTime, lateOrEarly, onLeave, missingOrAbsent, total, avgPresence };
  }, [rows, points]);

  // SVG coordinate helper
  const width = 620;
  const height = 180;
  const padX = 24;
  const padY = 20;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const coords = points.map((p, i) => {
    const x =
      points.length <= 1
        ? padX + innerW / 2
        : padX + (i / (points.length - 1)) * innerW;
    const y = padY + innerH - (p.presentPct / 100) * innerH;
    return { x, y, point: p };
  });

  const linePath =
    coords.length > 0
      ? coords.map((c, i) => `${i === 0 ? "M" : "L"} ${c.x} ${c.y}`).join(" ")
      : "";

  const areaPath =
    coords.length > 1
      ? `${linePath} L ${coords[coords.length - 1].x} ${height - padY} L ${coords[0].x} ${height - padY} Z`
      : "";

  const avgNum = Number(totals.avgPresence);
  const avgY = padY + innerH - (avgNum / 100) * innerH;
  const activeCoord =
    hoverIdx !== null && coords[hoverIdx] ? coords[hoverIdx] : coords[coords.length - 1];

  return (
    <div className="flex flex-col justify-between rounded-2xl border border-[#E4E7F0] bg-white p-5 shadow-sm">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-kpi text-lg font-bold text-[#111528]">
            {t.presenceTitle}
          </h2>
          <p className="text-xs text-[#5A6178]">{t.presenceSub}</p>
        </div>

        <div className="flex items-baseline gap-2">
          <span className="font-kpi text-3xl font-bold text-[#111528]">
            {totals.avgPresence}%
          </span>
          <span className="rounded-full bg-[#22C997]/15 px-2.5 py-0.5 text-xs font-semibold text-[#128562]">
            {t.presenceAvgTag}
          </span>
        </div>
      </div>

      {/* Chart */}
      <div className="relative my-4">
        {points.length === 0 ? (
          <div className="flex h-[180px] items-center justify-center rounded-xl bg-[#F5F7FC] text-xs text-[#9AA0B4]">
            {t.presenceEmpty}
          </div>
        ) : (
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="h-[180px] w-full overflow-visible"
          >
            <defs>
              <linearGradient id="cobaltArea" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#2F5BFF" stopOpacity="0.22" />
                <stop offset="100%" stopColor="#2F5BFF" stopOpacity="0.0" />
              </linearGradient>
            </defs>

            {/* Horizontal Grid */}
            {[0, 50, 100].map((pct) => {
              const y = padY + innerH - (pct / 100) * innerH;
              return (
                <line
                  key={pct}
                  x1={padX}
                  x2={width - padX}
                  y1={y}
                  y2={y}
                  stroke="#E4E7F0"
                  strokeDasharray="3 3"
                />
              );
            })}

            {/* Sunbeam Avg Reference Line */}
            <line
              x1={padX}
              x2={width - padX}
              y1={avgY}
              y2={avgY}
              stroke="#FFC93C"
              strokeWidth="1.5"
              strokeDasharray="5 4"
            />
            <text
              x={width - padX}
              y={avgY - 5}
              textAnchor="end"
              className="fill-[#946800] text-[10px] font-semibold"
            >
              AVG {totals.avgPresence}%
            </text>

            {/* Area & Line */}
            {areaPath && <path d={areaPath} fill="url(#cobaltArea)" />}
            {linePath && (
              <path
                d={linePath}
                fill="none"
                stroke="#2F5BFF"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {/* Data Points */}
            {coords.map((c, idx) => {
              const isSelected = activeCoord?.point.date === c.point.date;
              const labelStep = Math.max(1, Math.ceil(coords.length / 8));
              const showLabel =
                idx === 0 || idx === coords.length - 1 || idx % labelStep === 0;
              return (
                <g
                  key={c.point.date}
                  className="cursor-pointer"
                  onMouseEnter={() => setHoverIdx(idx)}
                  onMouseLeave={() => setHoverIdx(null)}
                >
                  <circle cx={c.x} cy={c.y} r="14" fill="transparent" />
                  <circle
                    cx={c.x}
                    cy={c.y}
                    r={isSelected ? 5.5 : 4}
                    fill={isSelected ? "#0B1640" : "#2F5BFF"}
                    stroke="#FFFFFF"
                    strokeWidth="2"
                  />
                  {showLabel && (
                    <text
                      x={c.x}
                      y={height - 2}
                      textAnchor="middle"
                      className="fill-[#9AA0B4] text-[10px]"
                    >
                      {c.point.date.slice(5)}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        )}

        {/* Floating Dark Tooltip */}
        {activeCoord && (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#0B1640] px-3.5 py-2 text-xs text-white">
            <span className="font-mono-tabular font-semibold text-[#FFC93C]">
              {activeCoord.point.date}
            </span>
            <span className="text-[#DCE3FF]">
              {t.presenceIn}: <strong>{activeCoord.point.presentPct}%</strong> (
              {activeCoord.point.onTime} {t.presenceOnTime.toLowerCase()} ·{" "}
              {activeCoord.point.lateOrEarly} {t.presenceLateEarly.toLowerCase()} ·{" "}
              {activeCoord.point.onLeave} {t.presenceLeave.toLowerCase()} ·{" "}
              {activeCoord.point.missingOrAbsent} {t.presenceMissing.toLowerCase()})
            </span>
          </div>
        )}
      </div>

      {/* 4-segment Proportional Summary Bar */}
      <div>
        <div className="mb-2 flex h-2.5 w-full overflow-hidden rounded-full bg-[#F5F7FC]">
          <div
            style={{ width: `${(totals.onTime / totals.total) * 100}%` }}
            className="bg-[#22C997]"
          />
          <div
            style={{ width: `${(totals.lateOrEarly / totals.total) * 100}%` }}
            className="bg-[#FFC93C]"
          />
          <div
            style={{ width: `${(totals.onLeave / totals.total) * 100}%` }}
            className="bg-[#2F5BFF]"
          />
          <div
            style={{
              width: `${(totals.missingOrAbsent / totals.total) * 100}%`,
            }}
            className="bg-[#FF5C7A]"
          />
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs text-[#5A6178]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#22C997]" />
            {t.presenceOnTime}: <strong className="text-[#111528]">{totals.onTime}</strong>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#FFC93C]" />
            {t.presenceLateEarly}:{" "}
            <strong className="text-[#111528]">{totals.lateOrEarly}</strong>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#2F5BFF]" />
            {t.presenceLeave}:{" "}
            <strong className="text-[#111528]">{totals.onLeave}</strong>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#FF5C7A]" />
            {t.presenceMissing}:{" "}
            <strong className="text-[#111528]">{totals.missingOrAbsent}</strong>
          </span>
        </div>
      </div>
    </div>
  );
};
