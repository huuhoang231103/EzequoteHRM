import React, { useMemo, useState } from "react";
import { FileCheck2, UserCheck } from "lucide-react";
import type { ChamCongRow } from "../types/attendance";
import { StatusBadge } from "./StatusBadge";
import { type Lang, translations } from "../i18n";

interface FormsExceptionsCardProps {
  rows: ChamCongRow[];
  lang: Lang;
}

type FilterPill = "all" | "leave" | "late" | "missing";

export const FormsExceptionsCard: React.FC<FormsExceptionsCardProps> = ({
  rows,
  lang,
}) => {
  const t = translations[lang];
  const [filter, setFilter] = useState<FilterPill>("all");

  const items = useMemo(() => {
    return rows.filter((r) => {
      if (filter === "leave") return r.attendance_status === "ON_LEAVE";
      if (filter === "late")
        return ["LATE", "EARLY_LEAVE", "LATE_AND_EARLY"].includes(
          r.attendance_status
        );
      if (filter === "missing")
        return r.attendance_status === "MISSING_CHECKOUT";
      return r.form_fill_ids !== null || r.attendance_status !== "PRESENT";
    });
  }, [rows, filter]);

  const pills: { id: FilterPill; label: string }[] = [
    { id: "all", label: t.formsAll },
    { id: "leave", label: t.formsLeave },
    { id: "late", label: t.formsLate },
    { id: "missing", label: t.formsMissing },
  ];

  return (
    <div className="flex flex-col justify-between rounded-2xl border border-[#E4E7F0] bg-white p-5 shadow-sm">
      <div>
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h2 className="font-kpi text-lg font-bold text-[#111528]">
              {t.formsTitle}
            </h2>
            <span className="rounded-full bg-[#FF5C7A]/12 px-2 py-0.5 text-xs font-semibold text-[#C42B49]">
              {items.length}
            </span>
          </div>
          <FileCheck2 className="h-4 w-4 text-[#2F5BFF]" />
        </div>

        {/* Filter Pills */}
        <div className="mb-4 flex flex-wrap gap-1.5">
          {pills.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setFilter(p.id)}
              className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                filter === p.id
                  ? "bg-[#0B1640] text-white"
                  : "bg-[#F5F7FC] text-[#5A6178] hover:bg-[#EEF2FF] hover:text-[#2F5BFF]"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* List */}
        <div className="max-h-[235px] space-y-2.5 overflow-y-auto pr-1">
          {items.length === 0 ? (
            <div className="rounded-xl bg-[#F5F7FC] py-10 text-center text-xs text-[#9AA0B4]">
              {t.formsEmpty}
            </div>
          ) : (
            items.slice(0, 12).map((row) => (
              <div
                key={`${row.ma_nv}-${row.work_date}`}
                className="flex items-center justify-between gap-2 rounded-xl border border-[#E4E7F0] bg-[#F5F7FC]/60 px-3 py-2.5"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono-tabular text-xs font-semibold text-[#2F5BFF]">
                      {row.ma_nv}
                    </span>
                    <span className="truncate text-sm font-semibold text-[#111528]">
                      {row.ten_nv || t.unknownName}
                    </span>
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[#5A6178]">
                    <span className="font-mono-tabular">{row.work_date}</span>
                    {row.approver && (
                      <span className="inline-flex items-center gap-1">
                        <UserCheck className="h-3 w-3 text-[#22C997]" />
                        {row.approver}
                      </span>
                    )}
                    {row.form_fill_ids && (
                      <span className="font-mono-tabular text-[#9AA0B4]">
                        #{row.form_fill_ids}
                      </span>
                    )}
                  </div>
                </div>

                <StatusBadge status={row.attendance_status} lang={lang} />
              </div>
            ))
          )}
        </div>
      </div>

      <div className="mt-3 border-t border-[#E4E7F0] pt-2.5 text-[11px] text-[#9AA0B4]">
        {t.formsFooter}
      </div>
    </div>
  );
};
