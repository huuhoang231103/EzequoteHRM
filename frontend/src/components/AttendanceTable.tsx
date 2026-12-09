import React, { useEffect, useMemo, useState } from "react";
import { Camera, ChevronLeft, ChevronRight, Download, RefreshCw } from "lucide-react";
import { type ChamCongRow, toNum } from "../types/attendance";
import { StatusBadge } from "./StatusBadge";
import { type Lang, translations } from "../i18n";

interface AttendanceTableProps {
  lang: Lang;
  rows: ChamCongRow[];
  fromDate: string;
  toDate: string;
  onFromDateChange: (val: string) => void;
  onToDateChange: (val: string) => void;
  canSync?: boolean;
  syncing: boolean;
  onSyncNow: () => void;
  onPreviewImage: (url: string, title: string) => void;
}

type TableFilter = "ALL" | "PRESENT" | "LATE" | "MISSING_CHECKOUT";

function formatTime(dt: string | null): string {
  if (!dt) return "—";
  const timePart = dt.split("T")[1] ?? dt.split(" ")[1] ?? dt;
  return timePart.slice(0, 5);
}

export const AttendanceTable: React.FC<AttendanceTableProps> = ({
  lang,
  rows,
  fromDate,
  toDate,
  onFromDateChange,
  onToDateChange,
  canSync = true,
  syncing,
  onSyncNow,
  onPreviewImage,
}) => {
  const t = translations[lang];
  const [tab, setTab] = useState<TableFilter>("ALL");
  const [page, setPage] = useState(1);
  const pageSize = 50;

  const counts = useMemo(() => {
    return {
      ALL: rows.length,
      PRESENT: rows.filter((r) => r.attendance_status === "PRESENT").length,
      LATE: rows.filter((r) =>
        ["LATE", "EARLY_LEAVE", "LATE_AND_EARLY"].includes(r.attendance_status)
      ).length,
      MISSING_CHECKOUT: rows.filter(
        (r) => r.attendance_status === "MISSING_CHECKOUT"
      ).length,
    };
  }, [rows]);

  const filtered = useMemo(() => {
    if (tab === "ALL") return rows;
    if (tab === "LATE") {
      return rows.filter((r) =>
        ["LATE", "EARLY_LEAVE", "LATE_AND_EARLY"].includes(r.attendance_status)
      );
    }
    return rows.filter((r) => r.attendance_status === tab);
  }, [rows, tab]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, safePage]);

  useEffect(() => {
    setPage(1);
  }, [tab, rows]);

  const handleExportCsv = () => {
    const header = [
      "MaNV",
      "TenNV",
      "Team",
      "WorkDate",
      "CheckIn",
      "CheckOut",
      "WorkedHours",
      "LateMinutes",
      "EarlyLeaveMinutes",
      "TotalDayOff",
      "WorkDayValue",
      "Status",
      "FormFillIds",
      "Approver",
    ];
    const lines = filtered.map((r) =>
      [
        r.ma_nv,
        `"${(r.ten_nv ?? "").replace(/"/g, '""')}"`,
        `"${(r.team ?? "").replace(/"/g, '""')}"`,
        r.work_date,
        formatTime(r.check_in_time),
        formatTime(r.check_out_time),
        toNum(r.worked_hours).toFixed(2),
        r.late_minutes,
        r.early_leave_minutes,
        toNum(r.total_day_off).toFixed(2),
        toNum(r.work_day_value).toFixed(2),
        r.attendance_status,
        `"${r.form_fill_ids ?? ""}"`,
        `"${r.approver ?? ""}"`,
      ].join(",")
    );

    const csv = "\uFEFF" + [header.join(","), ...lines].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `chamcong_${fromDate}_${toDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const tabs: { id: TableFilter; label: string; count: number }[] = [
    { id: "ALL", label: t.tableAll, count: counts.ALL },
    { id: "PRESENT", label: t.tableOnTime, count: counts.PRESENT },
    { id: "LATE", label: t.tableLate, count: counts.LATE },
    {
      id: "MISSING_CHECKOUT",
      label: t.tableMissing,
      count: counts.MISSING_CHECKOUT,
    },
  ];

  return (
    <div className="rounded-2xl border border-[#E4E7F0] bg-white p-5 shadow-sm">
      {/* Toolbar */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {tabs.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  active
                    ? "bg-[#0B1640] text-white"
                    : "bg-[#F5F7FC] text-[#5A6178] hover:bg-[#EEF2FF] hover:text-[#2F5BFF]"
                }`}
              >
                <span>{t.label}</span>
                <span
                  className={`font-mono-tabular rounded-full px-1.5 py-0.2 text-[10px] ${
                    active
                      ? "bg-white/20 text-white"
                      : "bg-white text-[#5A6178]"
                  }`}
                >
                  {t.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Date Range + Actions */}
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

          {canSync && (
            <button
              type="button"
              disabled={syncing}
              onClick={onSyncNow}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#2F5BFF] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#284CD9] disabled:opacity-60 sm:flex-none"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`}
              />
              {syncing ? t.syncing : t.syncBtn}
            </button>
          )}
        </div>
      </div>

      {/* Mobile Card List */}
      <div className="space-y-3 md:hidden">
        {paged.length === 0 ? (
          <div className="rounded-xl bg-[#F5F7FC] py-10 text-center text-xs text-[#9AA0B4]">
            {t.tableEmpty}
          </div>
        ) : (
          paged.map((row) => (
            <div
              key={`${row.ma_nv}-${row.work_date}`}
              className="rounded-xl border border-[#E4E7F0] bg-[#F5F7FC]/60 p-3.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#EEF2FF] font-mono-tabular text-xs font-bold text-[#2F5BFF]">
                    {(row.ten_nv || row.ma_nv).slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-[#111528]">
                      {row.ten_nv || t.unknownName}
                    </div>
                    <div className="truncate text-xs text-[#5A6178]">
                      <span className="font-mono-tabular font-medium text-[#2F5BFF]">
                        {row.ma_nv}
                      </span>
                      {row.team ? ` · ${row.team}` : ""}
                    </div>
                  </div>
                </div>
                <StatusBadge status={row.attendance_status} lang={lang} />
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2 border-t border-[#E4E7F0] pt-2.5 text-xs">
                <div>
                  <div className="text-[10px] text-[#9AA0B4] uppercase">{t.colDate}</div>
                  <div className="font-mono-tabular font-medium text-[#111528]">
                    {row.work_date}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[#9AA0B4] uppercase">In / Out</div>
                  <div className="font-mono-tabular font-medium text-[#111528]">
                    {formatTime(row.check_in_time)} – {formatTime(row.check_out_time)}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] text-[#9AA0B4] uppercase">{t.colHoursWork}</div>
                  <div className="font-mono-tabular font-semibold text-[#111528]">
                    {toNum(row.worked_hours).toFixed(1)}h ({toNum(row.work_day_value).toFixed(2)})
                  </div>
                </div>
              </div>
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
              <th className="py-3 px-3">{t.colCheckIn}</th>
              <th className="py-3 px-3">{t.colCheckOut}</th>
              <th className="py-3 px-3 text-right">{t.colHoursWork}</th>
              <th className="py-3 px-3 text-right">{t.colLateEarly}</th>
              <th className="py-3 px-3">{t.colForms}</th>
              <th className="py-3 pl-3 text-right">{t.colStatus}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E4E7F0]">
            {paged.length === 0 ? (
              <tr>
                <td
                  colSpan={8}
                  className="py-12 text-center text-sm text-[#9AA0B4]"
                >
                  {t.tableEmpty}
                </td>
              </tr>
            ) : (
              paged.map((row) => (
                <tr
                  key={`${row.ma_nv}-${row.work_date}`}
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
                    {row.work_date}
                  </td>

                  <td className="py-3 px-3">
                    <div className="flex items-center gap-2">
                      <span className="font-mono-tabular text-xs font-semibold text-[#111528]">
                        {formatTime(row.check_in_time)}
                      </span>
                      {row.check_in_image_url && (
                        <button
                          type="button"
                          onClick={() =>
                            onPreviewImage(
                              row.check_in_image_url!,
                              `Check-in · ${row.ten_nv || row.ma_nv} (${row.work_date})`
                            )
                          }
                          className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-[#EEF2FF] text-[#2F5BFF] hover:bg-[#2F5BFF] hover:text-white"
                          title="Xem ảnh Check-in Hanet"
                        >
                          <Camera className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </td>

                  <td className="py-3 px-3">
                    <div className="flex items-center gap-2">
                      <span className="font-mono-tabular text-xs font-semibold text-[#111528]">
                        {formatTime(row.check_out_time)}
                      </span>
                      {row.check_out_image_url && (
                        <button
                          type="button"
                          onClick={() =>
                            onPreviewImage(
                              row.check_out_image_url!,
                              `Check-out · ${row.ten_nv || row.ma_nv} (${row.work_date})`
                            )
                          }
                          className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-[#EEF2FF] text-[#2F5BFF] hover:bg-[#2F5BFF] hover:text-white"
                          title="Xem ảnh Check-out Hanet"
                        >
                          <Camera className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </td>

                  <td className="font-mono-tabular py-3 px-3 text-right text-xs">
                    <div className="font-semibold text-[#111528]">
                      {toNum(row.worked_hours).toFixed(2)}h
                    </div>
                    <div className="text-[#5A6178]">
                      {toNum(row.work_day_value).toFixed(2)} {t.workUnit}
                    </div>
                  </td>

                  <td className="font-mono-tabular py-3 px-3 text-right text-xs">
                    {row.late_minutes > 0 || row.early_leave_minutes > 0 ? (
                      <span className="font-semibold text-[#C42B49]">
                        {row.late_minutes}{t.minShort} / {row.early_leave_minutes}{t.minShort}
                      </span>
                    ) : (
                      <span className="text-[#9AA0B4]">0{t.minShort}</span>
                    )}
                  </td>

                  <td className="py-3 px-3 text-xs">
                    {row.form_fill_ids ? (
                      <div>
                        <span className="font-mono-tabular font-medium text-[#2F5BFF]">
                          #{row.form_fill_ids}
                        </span>
                        {row.approver && (
                          <div className="text-[11px] text-[#5A6178]">
                            {t.approvedBy}: {row.approver}
                          </div>
                        )}
                      </div>
                    ) : (
                      <span className="text-[#9AA0B4]">—</span>
                    )}
                  </td>

                  <td className="py-3 pl-3 text-right">
                    <StatusBadge status={row.attendance_status} lang={lang} />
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
