import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  Lock,
  X,
} from "lucide-react";
import { fetchHrmMonthly, UnauthorizedError } from "../api/chamcong";
import type { Lang } from "../i18n";
import type { HrmMonthlyRecord, HrmMonthlyResponse } from "../types/attendance";

interface HrmMonthlyPageProps {
  lang: Lang;
  searchQuery: string;
  onUnauthorized: () => void;
}

type MonthlyFilter = "ALL" | "HAS_LEAVE" | "HAS_LATE" | "HAS_OT";

function normalizeSearch(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase();
}

function fmtNum(val: number | null | undefined): string {
  if (val === null || val === undefined) return "—";
  return Number.isInteger(val) ? String(val) : val.toFixed(2).replace(/\.?0+$/, "");
}

export const HrmMonthlyPage: React.FC<HrmMonthlyPageProps> = ({
  lang,
  searchQuery,
  onUnauthorized,
}) => {
  const isVi = lang === "vi";
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [data, setData] = useState<HrmMonthlyResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<MonthlyFilter>("ALL");
  const [page, setPage] = useState(1);
  const pageSize = 50;

  const [selectedSheet, setSelectedSheet] = useState<HrmMonthlyRecord | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchHrmMonthly({ year, month });
      setData(res);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to load monthly data");
    } finally {
      setLoading(false);
    }
  }, [year, month, onUnauthorized]);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const records = data?.records ?? [];
    const q = normalizeSearch(searchQuery.trim());
    return records.filter((r) => {
      if (filter === "HAS_LEAVE" && (r.days_off ?? 0) <= 0) return false;
      if (
        filter === "HAS_LATE" &&
        (r.late_minutes ?? 0) <= 0 &&
        (r.early_leave_minutes ?? 0) <= 0
      ) {
        return false;
      }
      if (filter === "HAS_OT" && (r.weekend_ot_days ?? 0) <= 0) return false;
      if (!q) return true;
      return (
        normalizeSearch(r.ma_nv).includes(q) ||
        normalizeSearch(r.ten_nv ?? "").includes(q) ||
        normalizeSearch(r.ten_eng ?? "").includes(q) ||
        normalizeSearch(r.department ?? "").includes(q) ||
        normalizeSearch(r.group_code ?? "").includes(q)
      );
    });
  }, [data, filter, searchQuery]);

  useEffect(() => {
    setPage(1);
  }, [searchQuery, filter, year, month]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, safePage]);

  const parsedTimesheetDays = useMemo(() => {
    if (!selectedSheet?.timesheet_json) return null;
    try {
      const obj = JSON.parse(selectedSheet.timesheet_json) as {
        GhiChu?: string | null;
        Ngay?: string[];
      };
      return obj;
    } catch {
      return null;
    }
  }, [selectedSheet]);

  return (
    <div className="space-y-4">
      {/* Month/Year Meta Header */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <div className="rounded-[18px] border border-[#E4E7F0] bg-white p-4 shadow-[0_6px_24px_rgba(11,22,64,0.05)] sm:col-span-2">
          <div className="mb-2 flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5A6178]">
              <Calendar className="h-3.5 w-3.5 text-[#2F5BFF]" />
              {isVi ? "Kỳ công & phép" : "Monthly Period"}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-[#22C997]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#128562]">
              <Lock className="h-3 w-3" />
              {isVi ? "Chỉ đọc" : "Read-only"}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={month}
              onChange={(e) => setMonth(Number(e.target.value))}
              className="rounded-xl border border-[#E4E7F0] bg-[#F5F7FC] px-3 py-1.5 text-sm font-semibold text-[#111528] outline-none"
            >
              {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                <option key={m} value={m}>
                  {isVi ? `Tháng ${m}` : `Month ${m}`}
                </option>
              ))}
            </select>
            <select
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              className="rounded-xl border border-[#E4E7F0] bg-[#F5F7FC] px-3 py-1.5 text-sm font-semibold text-[#111528] outline-none"
            >
              {[2024, 2025, 2026, 2027].map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="rounded-[18px] border border-[#E4E7F0] bg-white p-4 shadow-[0_6px_24px_rgba(11,22,64,0.05)]">
          <div className="text-xs font-semibold text-[#5A6178]">
            {isVi ? "Công chuẩn tháng" : "Standard Days"}
          </div>
          <div className="font-kpi mt-1 text-2xl font-bold text-[#111528]">
            {data?.meta.standard_work_days ?? "—"}
          </div>
          <div className="mt-1 text-xs text-[#5A6178]">
            {data?.meta.is_closed === true
              ? isVi
                ? "Đã chốt bảng công"
                : "Closed"
              : data?.meta.is_closed === false
              ? isVi
                ? "Chưa chốt"
                : "Open"
              : isVi
              ? "Chưa có kỳ công"
              : "No timesheet"}
          </div>
        </div>

        <div className="rounded-[18px] border border-[#E4E7F0] bg-white p-4 shadow-[0_6px_24px_rgba(11,22,64,0.05)]">
          <div className="text-xs font-semibold text-[#5A6178]">
            {isVi ? "Nhân sự trong kỳ" : "Records in Period"}
          </div>
          <div className="font-kpi mt-1 text-2xl font-bold text-[#2F5BFF]">
            {filtered.length}
          </div>
          <div className="mt-1 text-xs text-[#5A6178]">
            {isVi ? `Tháng ${month}/${year}` : `Month ${month}/${year}`}
          </div>
        </div>
      </div>

      {/* Table Card */}
      <div className="rounded-[18px] border border-[#E4E7F0] bg-white p-5 shadow-[0_6px_24px_rgba(11,22,64,0.05)]">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: "ALL", label: isVi ? "Tất cả" : "All" },
                { id: "HAS_LEAVE", label: isVi ? "Có nghỉ phép" : "Has Leave" },
                { id: "HAS_LATE", label: isVi ? "Có đi trễ / về sớm" : "Late / Early" },
                { id: "HAS_OT", label: isVi ? "Có OT cuối tuần" : "Weekend OT" },
              ] as { id: MonthlyFilter; label: string }[]
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  filter === f.id
                    ? "bg-[#0B1640] text-white"
                    : "bg-[#F5F7FC] text-[#5A6178] hover:bg-[#E4E7F0]/70"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-[#FF5C7A]/30 bg-[#FF5C7A]/10 px-4 py-2.5 text-xs font-medium text-[#C42B49]">
            {error}
          </div>
        )}

        {loading ? (
          <div className="py-14 text-center text-sm text-[#5A6178]">
            {isVi ? "Đang tải bảng phép & công tháng..." : "Loading monthly summary..."}
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-14 text-center text-sm text-[#5A6178]">
            {isVi
              ? "Không có dữ liệu công/phép trong tháng đã chọn."
              : "No monthly records found for this period."}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] text-left text-sm">
              <thead>
                <tr className="border-b border-[#E4E7F0] text-[11px] font-semibold tracking-wider text-[#5A6178] uppercase">
                  <th className="py-2.5 pr-3">{isVi ? "Nhân viên" : "Employee"}</th>
                  <th className="py-2.5 px-2 text-right">{isVi ? "Phép tồn trước" : "Prev Leave"}</th>
                  <th className="py-2.5 px-2 text-right">{isVi ? "Ngày nghỉ" : "Days Off"}</th>
                  <th className="py-2.5 px-2 text-right">{isVi ? "Trừ lương" : "Unpaid"}</th>
                  <th className="py-2.5 px-2 text-right">{isVi ? "Phép còn lại" : "Remaining"}</th>
                  <th className="py-2.5 px-2 text-right">{isVi ? "Trễ / Sớm" : "Late / Early"}</th>
                  <th className="py-2.5 px-2 text-right">{isVi ? "OT cuối tuần" : "Weekend OT"}</th>
                  <th className="py-2.5 px-2 text-right">Urgent</th>
                  <th className="py-2.5 pl-2 text-right">{isVi ? "Bảng công" : "Timesheet"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F2F8]">
                {paged.map((r) => (
                  <tr key={r.ma_cc} className="hover:bg-[#F8FAFF]">
                    <td className="py-3 pr-3">
                      <div className="font-semibold text-[#111528]">
                        {r.ten_nv || r.ma_nv}
                        {r.ten_eng ? (
                          <span className="ml-1 text-xs font-normal text-[#5A6178]">
                            ({r.ten_eng})
                          </span>
                        ) : null}
                      </div>
                      <div className="font-mono-tabular text-xs text-[#2F5BFF]">
                        {r.ma_nv}
                        {r.department ? ` · ${r.department}` : ""}
                      </div>
                    </td>
                    <td className="font-mono-tabular py-3 px-2 text-right text-xs font-semibold text-[#111528]">
                      {fmtNum(r.prev_leave_balance)}
                    </td>
                    <td className="font-mono-tabular py-3 px-2 text-right text-xs text-[#111528]">
                      {fmtNum(r.days_off)}
                    </td>
                    <td className="font-mono-tabular py-3 px-2 text-right text-xs text-[#C42B49]">
                      {fmtNum(r.unpaid_days_off)}
                    </td>
                    <td className="font-mono-tabular py-3 px-2 text-right text-xs font-bold text-[#128562]">
                      {fmtNum(r.remaining_leave)}
                    </td>
                    <td className="font-mono-tabular py-3 px-2 text-right text-xs text-[#5A6178]">
                      {fmtNum(r.late_minutes)} / {fmtNum(r.early_leave_minutes)}
                    </td>
                    <td className="font-mono-tabular py-3 px-2 text-right text-xs font-semibold text-[#2F5BFF]">
                      {fmtNum(r.weekend_ot_days)}
                    </td>
                    <td className="font-mono-tabular py-3 px-2 text-right text-xs text-[#5A6178]">
                      {r.prev_urgent_count ?? "—"} / {r.current_urgent_count ?? "—"}
                    </td>
                    <td className="py-3 pl-2 text-right">
                      {r.timesheet_json ? (
                        <button
                          type="button"
                          onClick={() => setSelectedSheet(r)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#E4E7F0] bg-white px-2.5 py-1 text-xs font-semibold text-[#2F5BFF] hover:border-[#2F5BFF]"
                        >
                          <FileSpreadsheet className="h-3.5 w-3.5" />
                          {isVi ? "Chi tiết" : "View"}
                        </button>
                      ) : (
                        <span className="text-xs text-[#9AA0B4]">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && (
          <div className="mt-4 flex items-center justify-between border-t border-[#E4E7F0] pt-3 text-xs text-[#5A6178]">
            <span>
              {isVi ? "Trang" : "Page"} {safePage} / {totalPages}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E4E7F0] disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E4E7F0] disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Daily Timesheet Modal */}
      {selectedSheet && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1640]/50 p-4 backdrop-blur-xs"
          onClick={() => setSelectedSheet(null)}
        >
          <div
            className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#E4E7F0] bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between border-b border-[#E4E7F0] pb-3">
              <div>
                <h3 className="text-base font-bold text-[#111528]">
                  {selectedSheet.ten_nv || selectedSheet.ma_nv} ({selectedSheet.ma_nv})
                </h3>
                <p className="text-xs text-[#5A6178]">
                  {isVi ? `Bảng công tháng ${month}/${year}` : `Timesheet ${month}/${year}`}
                  {selectedSheet.timesheet_updated_at
                    ? ` · ${selectedSheet.timesheet_updated_at}`
                    : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSheet(null)}
                className="rounded-lg p-1.5 text-[#5A6178] hover:bg-[#F5F7FC]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {parsedTimesheetDays?.Ngay ? (
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
                {parsedTimesheetDays.Ngay.filter((v) => v !== null && v !== undefined).map((val, idx) => {
                  const weekday = new Date(year, month - 1, idx + 1).getDay();
                  const wdLabel = isVi
                    ? ["CN", "T2", "T3", "T4", "T5", "T6", "T7"][weekday]
                    : ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][weekday];
                  return (
                    <div
                      key={idx}
                      className={`rounded-xl border p-2 text-center text-xs ${
                        val === "OFF"
                          ? "border-[#E4E7F0] bg-[#F5F7FC] text-[#9AA0B4]"
                          : "border-[#2F5BFF]/20 bg-[#EDF1FF]/60 font-semibold text-[#0B1640]"
                      }`}
                    >
                      <div className="text-[10px] text-[#5A6178]">
                        {wdLabel} · {isVi ? idx + 1 : `D${idx + 1}`}
                      </div>
                      <div className="mt-0.5 truncate font-mono-tabular">{val || "—"}</div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <pre className="overflow-x-auto rounded-xl bg-[#F5F7FC] p-3 text-xs text-[#111528]">
                {selectedSheet.timesheet_json}
              </pre>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
