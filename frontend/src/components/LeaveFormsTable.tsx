import React, { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Download, UserCheck } from "lucide-react";
import type { FormFillRecord } from "../types/attendance";
import { type Lang, translations } from "../i18n";

interface LeaveFormsTableProps {
  lang: Lang;
  rows: FormFillRecord[];
  fromDate: string;
  toDate: string;
  onFromDateChange: (val: string) => void;
  onToDateChange: (val: string) => void;
}

type LeaveFilter = "ALL" | "DAY_OFF" | "LATE" | "EARLY" | "GO_OUT" | "OT";

function fmtDate(dt: string): string {
  return dt.split("T")[0]?.split(" ")[0] ?? dt;
}

export const LeaveFormsTable: React.FC<LeaveFormsTableProps> = ({
  lang,
  rows,
  fromDate,
  toDate,
  onFromDateChange,
  onToDateChange,
}) => {
  const t = translations[lang];
  const [filter, setFilter] = useState<LeaveFilter>("ALL");
  const [page, setPage] = useState(1);
  const pageSize = 50;

  const counts = useMemo(
    () => ({
      ALL: rows.length,
      DAY_OFF: rows.filter((r) => r.total_day_off > 0).length,
      LATE: rows.filter((r) => r.total_hours_di_tre > 0).length,
      EARLY: rows.filter((r) => r.total_hours_ve_som > 0).length,
      GO_OUT: rows.filter((r) => r.total_hours_go_out > 0).length,
      OT: rows.filter((r) => r.day_ot > 0).length,
    }),
    [rows]
  );

  const filtered = useMemo(() => {
    switch (filter) {
      case "DAY_OFF":
        return rows.filter((r) => r.total_day_off > 0);
      case "LATE":
        return rows.filter((r) => r.total_hours_di_tre > 0);
      case "EARLY":
        return rows.filter((r) => r.total_hours_ve_som > 0);
      case "GO_OUT":
        return rows.filter((r) => r.total_hours_go_out > 0);
      case "OT":
        return rows.filter((r) => r.day_ot > 0);
      default:
        return rows;
    }
  }, [rows, filter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, safePage]);

  useEffect(() => {
    setPage(1);
  }, [filter, rows]);

  const tabs: { id: LeaveFilter; label: string; count: number }[] = [
    { id: "ALL", label: t.leaveFilterAll, count: counts.ALL },
    { id: "DAY_OFF", label: t.leaveFilterDayOff, count: counts.DAY_OFF },
    { id: "LATE", label: t.leaveFilterLate, count: counts.LATE },
    { id: "EARLY", label: t.leaveFilterEarly, count: counts.EARLY },
    { id: "GO_OUT", label: t.leaveFilterGoOut, count: counts.GO_OUT },
    { id: "OT", label: t.leaveFilterOt, count: counts.OT },
  ];

  const handleExportCsv = () => {
    const header = [
      "ID",
      "MaNV",
      "TenNV",
      "TenEng",
      "Team",
      "FromDate",
      "ToDate",
      "Type",
      "Session",
      "TotalDayOff",
      "HoursLate",
      "HoursEarly",
      "HoursGoOut",
      "DayOT",
      "Approver",
    ];
    const lines = filtered.map((r) =>
      [
        r.id,
        r.ma_nv,
        `"${(r.ten_nv ?? "").replace(/"/g, '""')}"`,
        `"${(r.ten_eng ?? "").replace(/"/g, '""')}"`,
        `"${(r.team ?? "").replace(/"/g, '""')}"`,
        fmtDate(r.from_date),
        fmtDate(r.to_date),
        `"${r.servive ?? ""}"`,
        `"${r.session ?? ""}"`,
        r.total_day_off.toFixed(2),
        r.total_hours_di_tre.toFixed(2),
        r.total_hours_ve_som.toFixed(2),
        r.total_hours_go_out.toFixed(2),
        r.day_ot.toFixed(2),
        `"${r.approver ?? ""}"`,
      ].join(",")
    );

    const csv = "\uFEFF" + [header.join(","), ...lines].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `don_tu_${fromDate || "all"}_${toDate || "today"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="rounded-2xl border border-[#E4E7F0] bg-white p-5 shadow-sm">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {tabs.map((item) => {
            const active = filter === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setFilter(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  active
                    ? "bg-[#0B1640] text-white"
                    : "bg-[#F5F7FC] text-[#5A6178] hover:bg-[#EEF2FF] hover:text-[#2F5BFF]"
                }`}
              >
                <span>{item.label}</span>
                <span
                  className={`font-mono-tabular rounded-full px-1.5 py-0.2 text-[10px] ${
                    active
                      ? "bg-white/20 text-white"
                      : "bg-white text-[#5A6178]"
                  }`}
                >
                  {item.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex w-full flex-wrap items-center gap-2 xl:w-auto">
          <div className="grid w-full grid-cols-[1fr_auto_1fr] items-center gap-1.5 sm:flex sm:w-auto">
            <input
              type="date"
              value={fromDate}
              onChange={(e) => onFromDateChange(e.target.value)}
              className="font-mono-tabular w-full rounded-xl border border-[#E4E7F0] bg-[#F5F7FC] px-2.5 py-1.5 text-xs text-[#111528] outline-none focus:border-[#2F5BFF] sm:w-auto sm:px-3"
            />
            <span className="text-center text-xs text-[#9AA0B4]">→</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => onToDateChange(e.target.value)}
              className="font-mono-tabular w-full rounded-xl border border-[#E4E7F0] bg-[#F5F7FC] px-2.5 py-1.5 text-xs text-[#111528] outline-none focus:border-[#2F5BFF] sm:w-auto sm:px-3"
            />
          </div>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#E4E7F0] bg-white px-3 py-1.5 text-xs font-semibold text-[#111528] transition hover:border-[#2F5BFF] hover:text-[#2F5BFF] sm:flex-none"
          >
            <Download className="h-3.5 w-3.5" />
            {t.exportCsv}
          </button>
        </div>
      </div>

      {/* Mobile Card List */}
      <div className="space-y-3 md:hidden">
        {paged.length === 0 ? (
          <div className="rounded-xl bg-[#F5F7FC] py-10 text-center text-xs text-[#9AA0B4]">
            {t.leaveEmpty}
          </div>
        ) : (
          paged.map((row) => (
            <div
              key={row.id}
              className="rounded-xl border border-[#E4E7F0] bg-[#F5F7FC]/60 p-3.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#EEF2FF] font-mono-tabular text-xs font-bold text-[#2F5BFF]">
                    {(row.ten_nv || row.ma_nv).slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-[#111528]">
                      {row.ten_nv || t.unknownName}
                      {row.ten_eng && (
                        <span className="ml-1.5 text-xs font-medium text-[#5A6178]">
                          ({row.ten_eng})
                        </span>
                      )}
                    </div>
                    <div className="truncate text-xs text-[#5A6178]">
                      <span className="font-mono-tabular font-medium text-[#2F5BFF]">
                        {row.ma_nv}
                      </span>
                      {row.team ? ` · ${row.team}` : ""}
                    </div>
                  </div>
                </div>
                <span className="font-mono-tabular shrink-0 rounded-full bg-[#EEF2FF] px-2.5 py-0.5 text-xs font-semibold text-[#2F5BFF]">
                  #{row.id}
                </span>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2 border-t border-[#E4E7F0] pt-2.5 text-xs">
                <div>
                  <div className="text-[10px] text-[#9AA0B4] uppercase">{t.colDate}</div>
                  <div className="font-mono-tabular font-medium text-[#111528]">
                    {fmtDate(row.from_date)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[#9AA0B4] uppercase">{t.leaveColTypeSession}</div>
                  <div className="truncate font-medium text-[#111528]">
                    {row.servive || "—"}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] text-[#9AA0B4] uppercase">{t.leaveColDayOff}</div>
                  <div className="font-mono-tabular font-semibold text-[#111528]">
                    {row.total_day_off.toFixed(2)}
                  </div>
                </div>
              </div>

              {row.approver && (
                <div className="mt-2 flex items-center gap-1 text-[11px] text-[#5A6178]">
                  <UserCheck className="h-3 w-3 text-[#22C997]" />
                  <span>{t.leaveColApprover}: {row.approver}</span>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {/* Desktop Table */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-[#E4E7F0] font-mono-tabular text-[11px] font-semibold tracking-[0.08em] text-[#5A6178] uppercase">
              <th className="py-3 pr-4">{t.colEmployee}</th>
              <th className="py-3 px-3">{t.colDate}</th>
              <th className="py-3 px-3">{t.leaveColFormId}</th>
              <th className="py-3 px-3">{t.leaveColTypeSession}</th>
              <th className="py-3 px-3 text-right">{t.leaveColDayOff}</th>
              <th className="py-3 px-3 text-right">{t.leaveColLateEarlyGoOut}</th>
              <th className="py-3 px-3 text-right">{t.leaveColOt}</th>
              <th className="py-3 pl-3">{t.leaveColApprover}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E4E7F0]">
            {paged.length === 0 ? (
              <tr>
                <td
                  colSpan={8}
                  className="py-12 text-center text-sm text-[#9AA0B4]"
                >
                  {t.leaveEmpty}
                </td>
              </tr>
            ) : (
              paged.map((row) => (
                <tr
                  key={row.id}
                  className="transition-colors hover:bg-[#F5F7FC]/75"
                >
                  <td className="py-3 pr-4">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#EEF2FF] font-mono-tabular text-xs font-bold text-[#2F5BFF]">
                        {(row.ten_nv || row.ma_nv).slice(0, 2).toUpperCase()}
                      </div>
                      <div>
                        <div className="font-semibold text-[#111528]">
                          {row.ten_nv || t.unknownName}
                          {row.ten_eng && (
                            <span className="ml-1.5 rounded-md bg-[#EEF2FF] px-1.5 py-0.5 text-[11px] font-semibold text-[#2F5BFF]">
                              {row.ten_eng}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 text-xs text-[#5A6178]">
                          <span className="font-mono-tabular font-medium text-[#2F5BFF]">
                            {row.ma_nv}
                          </span>
                          {row.team && <span>· {row.team}</span>}
                        </div>
                      </div>
                    </div>
                  </td>

                  <td className="font-mono-tabular py-3 px-3 text-xs font-medium text-[#111528]">
                    {fmtDate(row.from_date) === fmtDate(row.to_date)
                      ? fmtDate(row.from_date)
                      : `${fmtDate(row.from_date)} → ${fmtDate(row.to_date)}`}
                  </td>

                  <td className="font-mono-tabular py-3 px-3 text-xs font-semibold text-[#2F5BFF]">
                    #{row.id}
                  </td>

                  <td className="py-3 px-3 text-xs text-[#5A6178]">
                    <div>{row.servive || "—"}</div>
                    {row.session && (
                      <div className="text-[11px] text-[#9AA0B4]">
                        {row.session}
                      </div>
                    )}
                  </td>

                  <td className="font-mono-tabular py-3 px-3 text-right text-xs font-semibold text-[#111528]">
                    {row.total_day_off.toFixed(2)}
                  </td>

                  <td className="font-mono-tabular py-3 px-3 text-right text-xs text-[#5A6178]">
                    {row.total_hours_di_tre.toFixed(1)}h /{" "}
                    {row.total_hours_ve_som.toFixed(1)}h /{" "}
                    {row.total_hours_go_out.toFixed(1)}h
                  </td>

                  <td className="font-mono-tabular py-3 px-3 text-right text-xs font-semibold text-[#111528]">
                    {row.day_ot.toFixed(2)}
                  </td>

                  <td className="py-3 pl-3 text-xs text-[#5A6178]">
                    {row.approver ? (
                      <span className="inline-flex items-center gap-1">
                        <UserCheck className="h-3.5 w-3.5 text-[#22C997]" />
                        {row.approver}
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {filtered.length > pageSize && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#E4E7F0] pt-3 text-xs text-[#5A6178]">
          <span className="font-mono-tabular">
            {(safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, filtered.length)} / {filtered.length}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E4E7F0] bg-white text-[#111528] hover:border-[#2F5BFF] disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="font-mono-tabular px-2 font-semibold text-[#111528]">
              {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E4E7F0] bg-white text-[#111528] hover:border-[#2F5BFF] disabled:opacity-40"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
