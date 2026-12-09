import React from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarOff,
  CheckCircle2,
  Users,
} from "lucide-react";
import { type ChamCongRow, toNum } from "../types/attendance";
import { type Lang, translations } from "../i18n";

interface KpiRowProps {
  rows: ChamCongRow[];
  lang: Lang;
}

export const KpiRow: React.FC<KpiRowProps> = ({ rows, lang }) => {
  const t = translations[lang];
  const uniqueEmployees = new Set(rows.map((r) => r.ma_nv)).size;
  const presentCount = rows.filter((r) =>
    ["PRESENT", "LATE", "EARLY_LEAVE", "LATE_AND_EARLY"].includes(
      r.attendance_status
    )
  ).length;
  const onTimeCount = rows.filter(
    (r) => r.attendance_status === "PRESENT"
  ).length;
  const onLeaveCount = rows.filter(
    (r) => r.attendance_status === "ON_LEAVE"
  ).length;
  const exceptionCount = rows.filter((r) =>
    ["LATE", "EARLY_LEAVE", "LATE_AND_EARLY", "MISSING_CHECKOUT"].includes(
      r.attendance_status
    )
  ).length;
  const missingCheckoutCount = rows.filter(
    (r) => r.attendance_status === "MISSING_CHECKOUT"
  ).length;

  const totalWorkDays = rows.reduce((acc, r) => acc + toNum(r.work_day_value), 0);
  const presentPct =
    rows.length > 0 ? Math.round((presentCount / rows.length) * 100) : 0;

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {/* Card 1: Featured Dark Gradient Card */}
      <div className="flex flex-col justify-between rounded-2xl bg-gradient-to-br from-[#0B1640] via-[#12225E] to-[#203EAF] p-5 text-white shadow-sm">
        <div className="flex items-center justify-between">
          <span className="font-mono-tabular text-[11px] font-semibold tracking-[0.12em] text-[#8FA6FF] uppercase">
            {t.kpiRecorded}
          </span>
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/10 text-[#FFC93C]">
            <Users className="h-4 w-4" strokeWidth={1.75} />
          </span>
        </div>

        <div className="my-3 flex items-baseline gap-3">
          <span className="font-kpi text-4xl font-bold tracking-tight">
            {uniqueEmployees}
          </span>
          <span className="inline-flex items-center gap-0.5 rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-semibold text-[#22C997]">
            <ArrowUpRight className="h-3.5 w-3.5" />
            {rows.length} {t.kpiRecords}
          </span>
        </div>

        <div className="flex items-center justify-between border-t border-white/10 pt-3 text-xs text-[#BDC7FF]">
          <span>{t.kpiTotalWorkDays}: {totalWorkDays.toFixed(2)} {t.kpiDaysUnit}</span>
          <svg className="h-5 w-16" viewBox="0 0 64 20" fill="none">
            <path
              d="M2 16 C14 14, 20 8, 30 10 C40 12, 48 4, 62 3"
              stroke="#FFC93C"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
        </div>
      </div>

      {/* Card 2: Present */}
      <div className="flex flex-col justify-between rounded-2xl border border-[#E4E7F0] bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between">
          <span className="font-mono-tabular text-[11px] font-semibold tracking-[0.12em] text-[#5A6178] uppercase">
            {t.kpiPresent}
          </span>
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#EEF2FF] text-[#2F5BFF]">
            <CheckCircle2 className="h-4 w-4" strokeWidth={1.75} />
          </span>
        </div>

        <div className="my-3 flex items-baseline gap-3">
          <span className="font-kpi text-4xl font-bold tracking-tight text-[#111528]">
            {presentCount}
          </span>
          <span className="inline-flex items-center gap-0.5 rounded-full bg-[#22C997]/15 px-2.5 py-0.5 text-xs font-semibold text-[#128562]">
            <ArrowUpRight className="h-3.5 w-3.5" />
            {presentPct}%
          </span>
        </div>

        <div className="flex items-center justify-between border-t border-[#E4E7F0] pt-3 text-xs text-[#5A6178]">
          <span>{onTimeCount} {t.kpiOnTimeTurns}</span>
          <svg className="h-5 w-16" viewBox="0 0 64 20" fill="none">
            <path
              d="M2 15 L16 12 L30 13 L46 6 L62 4"
              stroke="#2F5BFF"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      </div>

      {/* Card 3: On Leave */}
      <div className="flex flex-col justify-between rounded-2xl border border-[#E4E7F0] bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between">
          <span className="font-mono-tabular text-[11px] font-semibold tracking-[0.12em] text-[#5A6178] uppercase">
            {t.kpiLeave}
          </span>
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#FFC93C]/20 text-[#946800]">
            <CalendarOff className="h-4 w-4" strokeWidth={1.75} />
          </span>
        </div>

        <div className="my-3 flex items-baseline gap-3">
          <span className="font-kpi text-4xl font-bold tracking-tight text-[#111528]">
            {onLeaveCount}
          </span>
          <span className="inline-flex items-center rounded-full bg-[#EEF2FF] px-2.5 py-0.5 text-xs font-semibold text-[#203EAF]">
            {t.kpiLeaveTag}
          </span>
        </div>

        <div className="flex items-center justify-between border-t border-[#E4E7F0] pt-3 text-xs text-[#5A6178]">
          <span>{t.kpiLeaveSub}</span>
          <svg className="h-5 w-16" viewBox="0 0 64 20" fill="none">
            <path
              d="M2 8 L18 11 L34 9 L48 13 L62 10"
              stroke="#5A6178"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
        </div>
      </div>

      {/* Card 4: Exceptions */}
      <div className="flex flex-col justify-between rounded-2xl border border-[#E4E7F0] bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between">
          <span className="font-mono-tabular text-[11px] font-semibold tracking-[0.12em] text-[#5A6178] uppercase">
            {t.kpiExceptions}
          </span>
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#FF5C7A]/15 text-[#C42B49]">
            <AlertTriangle className="h-4 w-4" strokeWidth={1.75} />
          </span>
        </div>

        <div className="my-3 flex items-baseline gap-3">
          <span className="font-kpi text-4xl font-bold tracking-tight text-[#111528]">
            {exceptionCount}
          </span>
          <span className="inline-flex items-center rounded-full bg-[#FF5C7A]/15 px-2.5 py-0.5 text-xs font-semibold text-[#C42B49]">
            {missingCheckoutCount} {t.kpiMissingOut}
          </span>
        </div>

        <div className="flex items-center justify-between border-t border-[#E4E7F0] pt-3 text-xs text-[#5A6178]">
          <span>{t.kpiExceptionsSub}</span>
          <div className="flex items-end gap-1 h-5">
            <span className="w-1.5 h-2 rounded-sm bg-[#DCE3FF]" />
            <span className="w-1.5 h-3 rounded-sm bg-[#BDC7FF]" />
            <span className="w-1.5 h-2.5 rounded-sm bg-[#8FA6FF]" />
            <span className="w-1.5 h-4 rounded-sm bg-[#5E7BFF]" />
            <span className="w-1.5 h-5 rounded-sm bg-[#2F5BFF]" />
          </div>
        </div>
      </div>
    </div>
  );
};
