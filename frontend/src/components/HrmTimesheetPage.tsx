import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  FileText,
  Lock,
  X,
} from "lucide-react";
import { fetchHrmTimesheet, UnauthorizedError } from "../api/chamcong";
import type { Lang } from "../i18n";
import type { HrmTimesheetResponse, HrmTimesheetRow } from "../types/attendance";
import {
  exportExcelXml,
  exportPdfPrint,
  type ExportColumn,
} from "../utils/exportReport";

interface HrmTimesheetPageProps {
  lang: Lang;
  searchQuery: string;
  onUnauthorized: () => void;
}

type TimesheetFilter = "ALL" | "FULL" | "SHORT" | "HAS_OT";

function normalizeSearch(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase();
}

export const HrmTimesheetPage: React.FC<HrmTimesheetPageProps> = ({
  lang,
  searchQuery,
  onUnauthorized,
}) => {
  const isVi = lang === "vi";
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [data, setData] = useState<HrmTimesheetResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<TimesheetFilter>("ALL");
  const [page, setPage] = useState(1);
  const pageSize = 50;
  const [selectedRow, setSelectedRow] = useState<HrmTimesheetRow | null>(null);
  const [leaveModalRow, setLeaveModalRow] = useState<HrmTimesheetRow | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchHrmTimesheet({ year, month });
      setData(res);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to load timesheet");
    } finally {
      setLoading(false);
    }
  }, [year, month, onUnauthorized]);

  useEffect(() => {
    load();
  }, [load]);

  const stdDays = data?.standard_work_days ?? 22;

  const filtered = useMemo(() => {
    const rows = data?.rows ?? [];
    const q = normalizeSearch(searchQuery.trim());
    return rows.filter((r) => {
      if (filter === "FULL" && r.total_work_days < stdDays) return false;
      if (filter === "SHORT" && r.total_work_days >= stdDays) return false;
      if (filter === "HAS_OT" && r.total_ot_days <= 0) return false;
      if (!q) return true;
      return (
        normalizeSearch(r.ma_nv).includes(q) ||
        normalizeSearch(r.ten_nv ?? "").includes(q) ||
        normalizeSearch(r.ten_eng ?? "").includes(q) ||
        normalizeSearch(r.department ?? "").includes(q) ||
        normalizeSearch(r.team ?? "").includes(q) ||
        normalizeSearch(r.office ?? "").includes(q)
      );
    });
  }, [data, filter, searchQuery, stdDays]);

  useEffect(() => {
    setPage(1);
  }, [searchQuery, filter, year, month]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, safePage]);

  const totals = useMemo(() => {
    return filtered.reduce(
      (acc, r) => {
        acc.workDays += r.total_work_days;
        acc.hours += r.total_worked_hours;
        acc.ot += r.total_ot_days;
        return acc;
      },
      { workDays: 0, hours: 0, ot: 0 }
    );
  }, [filtered]);

  const handleExportCsv = () => {
    const headers = [
      "MaNV",
      "TenNV",
      "TenEng",
      "Department",
      "Team",
      "Office",
      "ActualWorkDays",
      "FormFillLeave",
      "HolidayDays",
      "TotalPayableDays",
      "WorkedHours",
      "OnTimeDays",
      "LateOrEarlyDays",
      "MissingCheckoutDays",
      "LeaveDays",
      "LateMinutes",
      "EarlyMinutes",
      "OTDays",
    ];
    const lines = [
      headers.join(","),
      ...filtered.map((r) =>
        [
          r.ma_nv,
          `"${(r.ten_nv ?? "").replace(/"/g, '""')}"`,
          `"${(r.ten_eng ?? "").replace(/"/g, '""')}"`,
          `"${(r.department ?? "").replace(/"/g, '""')}"`,
          `"${(r.team ?? "").replace(/"/g, '""')}"`,
          `"${(r.office ?? "").replace(/"/g, '""')}"`,
          r.actual_work_days.toFixed(2),
          r.form_leave_days.toFixed(2),
          r.holiday_days.toFixed(2),
          r.total_work_days.toFixed(2),
          r.total_worked_hours.toFixed(2),
          r.on_time_days,
          r.late_or_early_days,
          r.missing_checkout_days,
          r.total_leave_days.toFixed(2),
          r.total_late_minutes,
          r.total_early_minutes,
          r.total_ot_days.toFixed(2),
        ].join(",")
      ),
    ];
    const blob = new Blob(["\uFEFF" + lines.join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `timesheet-${year}-${String(month).padStart(2, "0")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const buildReportColumns = (): ExportColumn<HrmTimesheetRow>[] => [
    { header: isVi ? "Mã NV" : "Emp ID", width: 70, value: (r) => r.ma_nv },
    { header: isVi ? "Họ tên" : "Full Name", width: 145, value: (r) => r.ten_nv ?? "" },
    { header: isVi ? "Tên tiếng Anh" : "English Name", width: 110, value: (r) => r.ten_eng ?? "" },
    { header: isVi ? "Phòng ban" : "Department", width: 110, value: (r) => r.department ?? "" },
    { header: "Team", width: 95, value: (r) => r.team ?? "" },
    { header: isVi ? "Văn phòng" : "Office", width: 85, value: (r) => r.office ?? "" },
    {
      header: isVi ? "Đi làm (Camera)" : "Actual Work",
      width: 75,
      type: "number",
      value: (r) => Number(r.actual_work_days.toFixed(2)),
    },
    {
      header: isVi ? "Nghỉ phép" : "Leave",
      width: 65,
      type: "number",
      value: (r) => Number(r.form_leave_days.toFixed(2)),
    },
    {
      header: isVi ? "Ngày lễ" : "Holiday",
      width: 65,
      type: "number",
      value: (r) => Number(r.holiday_days.toFixed(2)),
    },
    {
      header: isVi ? "Tổng công" : "Payable",
      width: 70,
      type: "number",
      value: (r) => Number(r.total_work_days.toFixed(2)),
    },
    {
      header: isVi ? "Tổng giờ" : "Hours",
      width: 65,
      type: "number",
      value: (r) => Number(r.total_worked_hours.toFixed(2)),
    },
    { header: isVi ? "Đúng giờ" : "On Time", width: 65, type: "number", value: (r) => r.on_time_days },
    { header: isVi ? "Trễ / Sớm" : "Late / Early", width: 70, type: "number", value: (r) => r.late_or_early_days },
    { header: isVi ? "Thiếu out" : "Missing Out", width: 65, type: "number", value: (r) => r.missing_checkout_days },
    {
      header: isVi ? "Phút trễ" : "Late Min",
      width: 60,
      type: "number",
      value: (r) => r.total_late_minutes,
    },
    {
      header: isVi ? "Phút sớm" : "Early Min",
      width: 60,
      type: "number",
      value: (r) => r.total_early_minutes,
    },
    {
      header: "OT",
      width: 55,
      type: "number",
      value: (r) => Number(r.total_ot_days.toFixed(2)),
    },
  ];

  const reportPeriodLabel = `${String(month).padStart(2, "0")}/${year}`;
  const reportTitle = isVi
    ? `Bảng công tháng ${reportPeriodLabel}`
    : `Monthly Timesheet · ${reportPeriodLabel}`;
  const reportSubtitle = isVi
    ? `Tổng nhân viên: ${filtered.length} · Công chuẩn: ${
        data?.standard_work_days ?? "-"
      } · Tổng công: ${totals.workDays.toFixed(2)} · Tổng OT: ${totals.ot.toFixed(2)}`
    : `Employees: ${filtered.length} · Standard Work Days: ${
        data?.standard_work_days ?? "-"
      } · Total Work Days: ${totals.workDays.toFixed(2)} · Total OT: ${totals.ot.toFixed(2)}`;

  const handleExportExcel = () => {
    exportExcelXml({
      filename: `timesheet-${year}-${String(month).padStart(2, "0")}.xls`,
      sheetName: `Timesheet ${year}-${String(month).padStart(2, "0")}`,
      title: reportTitle,
      subtitle: reportSubtitle,
      columns: buildReportColumns(),
      rows: filtered,
    });
  };

  const handleExportPdf = () => {
    exportPdfPrint({
      title: reportTitle,
      subtitle: reportSubtitle,
      columns: buildReportColumns(),
      rows: filtered,
    });
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <div className="rounded-[18px] border border-[#E4E7F0] bg-white p-4 shadow-[0_6px_24px_rgba(11,22,64,0.05)]">
          <div className="mb-2 flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5A6178]">
              <Calendar className="h-3.5 w-3.5 text-[#2F5BFF]" />
              {isVi ? "Kỳ tính công" : "Period"}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-[#22C997]/10 px-2 py-0.5 text-[11px] font-semibold text-[#128562]">
              <Lock className="h-3 w-3" />
              {isVi ? "Chỉ đọc" : "Read-only"}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={month}
              onChange={(e) => setMonth(Number(e.target.value))}
              className="rounded-xl border border-[#E4E7F0] bg-[#F5F7FC] px-2.5 py-1.5 text-sm font-semibold text-[#111528] outline-none"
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
              className="rounded-xl border border-[#E4E7F0] bg-[#F5F7FC] px-2.5 py-1.5 text-sm font-semibold text-[#111528] outline-none"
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
            {isVi ? "Công chuẩn tháng" : "Standard Work Days"}
          </div>
          <div className="font-kpi mt-1 text-2xl font-bold text-[#111528]">
            {data?.standard_work_days ?? "—"}
          </div>
          <div className="mt-1 text-xs text-[#5A6178]">
            {filtered.length} {isVi ? "nhân sự" : "employees"}
          </div>
        </div>

        <div className="rounded-[18px] border border-[#E4E7F0] bg-white p-4 shadow-[0_6px_24px_rgba(11,22,64,0.05)]">
          <div className="text-xs font-semibold text-[#5A6178]">
            {isVi ? "Tổng công quy đổi" : "Total Work Days"}
          </div>
          <div className="font-kpi mt-1 text-2xl font-bold text-[#2F5BFF]">
            {totals.workDays.toFixed(2)}
          </div>
          <div className="mt-1 font-mono-tabular text-xs text-[#5A6178]">
            {totals.hours.toFixed(1)}h
          </div>
        </div>

        <div className="rounded-[18px] border border-[#E4E7F0] bg-white p-4 shadow-[0_6px_24px_rgba(11,22,64,0.05)]">
          <div className="text-xs font-semibold text-[#5A6178]">
            {isVi ? "Tổng OT (đơn duyệt)" : "Total Approved OT"}
          </div>
          <div className="font-kpi mt-1 text-2xl font-bold text-[#128562]">
            {totals.ot.toFixed(2)}
          </div>
          <div className="mt-1 text-xs text-[#5A6178]">
            {isVi ? "ngày OT" : "OT days"}
          </div>
        </div>
      </div>

      <div className="rounded-[18px] border border-[#E4E7F0] bg-white p-5 shadow-[0_6px_24px_rgba(11,22,64,0.05)]">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: "ALL", label: isVi ? "Tất cả" : "All" },
                { id: "FULL", label: isVi ? `Đủ công (≥ ${stdDays})` : `Full (≥ ${stdDays})` },
                { id: "SHORT", label: isVi ? `Chưa đủ (< ${stdDays})` : `Under (< ${stdDays})` },
                { id: "HAS_OT", label: isVi ? "Có OT" : "Has OT" },
              ] as { id: TimesheetFilter; label: string }[]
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

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filtered.length === 0}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#E4E7F0] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#111528] hover:border-[#2F5BFF] hover:text-[#2F5BFF] disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={filtered.length === 0}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#1FA971]/35 bg-[#1FA971]/10 px-3.5 py-1.5 text-xs font-semibold text-[#147A50] hover:bg-[#1FA971]/20 disabled:opacity-40"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Export Excel
            </button>
            <button
              type="button"
              onClick={handleExportPdf}
              disabled={filtered.length === 0}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#C42B49]/30 bg-[#FF5C7A]/10 px-3.5 py-1.5 text-xs font-semibold text-[#C42B49] hover:bg-[#FF5C7A]/20 disabled:opacity-40"
            >
              <FileText className="h-3.5 w-3.5" />
              Export PDF
            </button>
          </div>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-[#FF5C7A]/30 bg-[#FF5C7A]/10 px-4 py-2.5 text-xs font-medium text-[#C42B49]">
            {error}
          </div>
        )}

        {loading ? (
          <div className="py-14 text-center text-sm text-[#5A6178]">
            {isVi ? "Đang tổng hợp bảng tính công..." : "Calculating monthly timesheet..."}
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-14 text-center text-sm text-[#5A6178]">
            {isVi
              ? "Chưa có dữ liệu chấm công trong tháng đã chọn."
              : "No timesheet records for this period."}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-left text-sm">
              <thead>
                <tr className="border-b border-[#E4E7F0] text-[11px] font-semibold tracking-wider text-[#5A6178] uppercase">
                  <th className="py-2.5 pr-3">{isVi ? "Nhân viên" : "Employee"}</th>
                  <th className="py-2.5 px-2 text-right">{isVi ? "Đi làm (Camera)" : "Actual Work"}</th>
                  <th className="py-2.5 px-2 text-right">{isVi ? "Nghỉ phép" : "Leave"}</th>
                  <th className="py-2.5 px-2 text-right">{isVi ? "Ngày lễ" : "Holiday"}</th>
                  <th className="py-2.5 px-2 text-right">{isVi ? "Tổng công" : "Payable"}</th>
                  <th className="py-2.5 px-2 text-right">{isVi ? "Tổng giờ" : "Hours"}</th>
                  <th className="py-2.5 px-2 text-right">{isVi ? "Đúng giờ" : "On Time"}</th>
                  <th className="py-2.5 px-2 text-right">{isVi ? "Trễ / Sớm" : "Late / Early"}</th>
                  <th className="py-2.5 px-2 text-right">{isVi ? "Thiếu out" : "Missing Out"}</th>
                  <th className="py-2.5 px-2 text-right">{isVi ? "Phút trễ/sớm" : "Min L/E"}</th>
                  <th className="py-2.5 px-2 text-right">OT</th>
                  <th className="py-2.5 pl-2 text-right">{isVi ? "Lịch" : "Calendar"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F2F8]">
                {paged.map((r) => (
                  <tr key={r.ma_nv} className="hover:bg-[#F8FAFF]">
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
                        {r.department || r.team ? ` · ${r.department || r.team}` : ""}
                      </div>
                    </td>
                    <td className="font-mono-tabular py-3 px-2 text-right text-xs font-bold text-[#128562]">
                      {r.actual_work_days.toFixed(2)}
                    </td>
                    <td className="font-mono-tabular py-3 px-2 text-right text-xs font-semibold text-[#C42B49]">
                      {r.form_leave_details.length > 0 ? (
                        <button
                          type="button"
                          onClick={() => setLeaveModalRow(r)}
                          className="inline-flex items-center rounded-lg px-2 py-1 underline decoration-[#C42B49]/40 underline-offset-2 transition hover:bg-[#FFF0F3]"
                          title={isVi ? "Bấm xem danh sách ngày/buổi đã nghỉ" : "Click to view leave dates & sessions"}
                        >
                          {r.form_leave_days.toFixed(2)}
                        </button>
                      ) : (
                        <span className="text-[#5A6178]">{r.form_leave_days.toFixed(2)}</span>
                      )}
                    </td>
                    <td className="font-mono-tabular py-3 px-2 text-right text-xs font-semibold text-[#B87D14]">
                      {r.holiday_days.toFixed(2)}
                    </td>
                    <td className="font-mono-tabular py-3 px-2 text-right text-xs font-bold text-[#2F5BFF]">
                      {r.total_work_days.toFixed(2)}
                    </td>
                    <td className="font-mono-tabular py-3 px-2 text-right text-xs text-[#111528]">
                      {r.total_worked_hours.toFixed(1)}h
                    </td>
                    <td className="font-mono-tabular py-3 px-2 text-right text-xs text-[#128562]">
                      {r.on_time_days}
                    </td>
                    <td className="font-mono-tabular py-3 px-2 text-right text-xs text-[#B87D14]">
                      {r.late_or_early_days}
                    </td>
                    <td className="font-mono-tabular py-3 px-2 text-right text-xs text-[#C42B49]">
                      {r.missing_checkout_days}
                    </td>
                    <td className="font-mono-tabular py-3 px-2 text-right text-xs text-[#5A6178]">
                      {r.total_late_minutes}{isVi ? "p" : "m"} / {r.total_early_minutes}{isVi ? "p" : "m"}
                    </td>
                    <td className="font-mono-tabular py-3 px-2 text-right text-xs font-semibold text-[#128562]">
                      {r.total_ot_days.toFixed(2)}
                    </td>
                    <td className="py-3 pl-2 text-right">
                      {r.sheet_days ? (
                        <button
                          type="button"
                          onClick={() => setSelectedRow(r)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#E4E7F0] bg-white px-2.5 py-1 text-xs font-semibold text-[#2F5BFF] hover:border-[#2F5BFF]"
                        >
                          <FileSpreadsheet className="h-3.5 w-3.5" />
                          {isVi ? "Xem" : "View"}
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

      {/* Daily Sheet Modal */}
      {selectedRow?.sheet_days && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1640]/50 p-4 backdrop-blur-xs"
          onClick={() => setSelectedRow(null)}
        >
          <div
            className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#E4E7F0] bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between border-b border-[#E4E7F0] pb-3">
              <div>
                <h3 className="text-base font-bold text-[#111528]">
                  {selectedRow.ten_nv || selectedRow.ma_nv} ({selectedRow.ma_nv})
                </h3>
                <p className="text-xs text-[#5A6178]">
                  {isVi
                    ? `Bảng công tháng ${month}/${year} · Tổng công: ${selectedRow.total_work_days.toFixed(2)}`
                    : `Timesheet ${month}/${year} · Total work days: ${selectedRow.total_work_days.toFixed(2)}`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRow(null)}
                className="rounded-lg p-1.5 text-[#5A6178] hover:bg-[#F5F7FC]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {selectedRow.sheet_note && (
              <div className="mb-3 rounded-xl bg-[#F5F7FC] px-3 py-2 text-xs text-[#5A6178]">
                {selectedRow.sheet_note}
              </div>
            )}

            <div className="mb-3 flex flex-wrap items-center gap-3 text-[11px] text-[#5A6178]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm border border-[#2F5BFF]/30 bg-[#EDF1FF]" />
                {isVi ? "Đi làm" : "Working"}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm border border-[#22C997] bg-[#E8FBF4]" />
                {isVi ? "OT hợp lệ (Quét + OT)" : "Valid OT (Scan + OT)"}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm border border-[#FF5C7A] bg-[#FFF0F3]" />
                {isVi ? "Nghỉ phép / OT thiếu quét" : "Leave / OT Missing Scan"}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm border border-[#FFC93C] bg-[#FFF8E6]" />
                {isVi ? "Ngày lễ / Phép (L)" : "Holiday / Paid Leave"}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm border border-[#E4E7F0] bg-[#F5F7FC]" />
                {isVi ? "OFF / Quét không OT" : "OFF / Scan w/o OT"}
              </span>
            </div>

            <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
              {selectedRow.sheet_days.map((val, idx) => {
                const dayNum = idx + 1;
                const weekday = new Date(year, month - 1, dayNum).getDay();
                const wdLabel = isVi
                  ? ["CN", "T2", "T3", "T4", "T5", "T6", "T7"][weekday]
                  : ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][weekday];
                const isHolidayCell = val.trim().toUpperCase() === "LỄ";
                const isLeaveCell =
                  isHolidayCell ||
                  val.trim().toUpperCase() === "L" ||
                  val.trim().toUpperCase() === "P";
                const displayVal = isHolidayCell ? (isVi ? "Lễ" : "Holiday") : val || "—";
                const formTag = selectedRow.form_leave_dates.find((f) => f.day === dayNum);
                const isOtValid = selectedRow.ot_valid_days?.includes(dayNum);
                const isOtMissing = selectedRow.ot_missing_scan_days?.includes(dayNum);
                const isUnregWeekend =
                  selectedRow.ot_unregistered_weekend_days?.includes(dayNum);

                const cellClass = isOtValid
                  ? "border-[#22C997] bg-[#E8FBF4] font-semibold text-[#128562]"
                  : isOtMissing
                  ? "border-[#FF5C7A] bg-[#FFF0F3] font-semibold text-[#C42B49]"
                  : formTag
                  ? "border-[#FF5C7A]/50 bg-[#FFF0F3] font-semibold text-[#C42B49]"
                  : isLeaveCell
                  ? "border-[#FFC93C] bg-[#FFF8E6] font-semibold text-[#B87D14]"
                  : isUnregWeekend || val === "OFF"
                  ? "border-[#E4E7F0] bg-[#F5F7FC] text-[#9AA0B4]"
                  : "border-[#2F5BFF]/20 bg-[#EDF1FF]/60 font-semibold text-[#0B1640]";
                return (
                  <div
                    key={idx}
                    title={
                      isOtValid
                        ? isVi
                          ? "OT hợp lệ (Có quét mặt & có bật OT)"
                          : "Valid OT (Scanned & OT enabled)"
                        : isOtMissing
                        ? isVi
                          ? "Có bật OT nhưng không quét mặt"
                          : "OT enabled without face scan"
                        : isUnregWeekend
                        ? isVi
                          ? "Có quét mặt nhưng chưa bật OT"
                          : "Scanned on weekend without OT"
                        : formTag
                        ? `${isVi ? "Đơn nghỉ" : "Form leave"}: -${formTag.days_off}d`
                        : undefined
                    }
                    className={`flex min-h-[54px] flex-col justify-center rounded-xl border px-2 py-1.5 text-center text-xs ${cellClass}`}
                  >
                    <div className="text-[10px] leading-tight opacity-80">
                      {wdLabel} · {isVi ? dayNum : `D${dayNum}`}
                    </div>
                    <div className="mt-1 flex items-center justify-center gap-1 font-mono-tabular leading-tight">
                      <span className="truncate">{displayVal}</span>
                      {isOtValid && (
                        <span className="rounded bg-[#128562]/15 px-1 py-0.5 text-[9px] font-bold text-[#128562]">
                          OT
                        </span>
                      )}
                      {isOtMissing && (
                        <span className="rounded bg-[#C42B49]/15 px-1 py-0.5 text-[9px] font-bold text-[#C42B49]">
                          OT!
                        </span>
                      )}
                      {formTag && (
                        <span className="rounded bg-[#C42B49]/15 px-1 py-0.5 text-[9px] font-bold text-[#C42B49]">
                          -{formTag.days_off}d
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Approved Leave Forms Detail Modal */}
      {leaveModalRow && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1640]/50 p-4 backdrop-blur-xs"
          onClick={() => setLeaveModalRow(null)}
        >
          <div
            className="max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[#E4E7F0] bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between border-b border-[#E4E7F0] pb-3">
              <div>
                <h3 className="text-base font-bold text-[#111528]">
                  {leaveModalRow.ten_nv || leaveModalRow.ma_nv} ({leaveModalRow.ma_nv})
                </h3>
                <p className="text-xs text-[#5A6178]">
                  {isVi
                    ? `Chi tiết các ngày & buổi đã nghỉ tháng ${month}/${year} · Tổng trừ: -${leaveModalRow.form_leave_days.toFixed(2)} ngày`
                    : `Leave dates & sessions ${month}/${year} · Total: -${leaveModalRow.form_leave_days.toFixed(2)} days`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLeaveModalRow(null)}
                className="rounded-lg p-1.5 text-[#5A6178] hover:bg-[#F5F7FC]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-2.5">
              {leaveModalRow.form_leave_details.map((item) => (
                <div
                  key={item.form_id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E4E7F0] bg-[#F8FAFF] px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2 font-semibold text-[#111528]">
                      <span className="font-mono-tabular text-[#2F5BFF]">
                        #{item.form_id}
                      </span>
                      <span className="font-mono-tabular">
                        {item.from_date === item.to_date
                          ? item.from_date
                          : `${item.from_date} → ${item.to_date}`}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[#5A6178]">
                      {item.servive || "Leave"} ·{" "}
                      <span className="font-semibold text-[#0B1640]">
                        {item.session || (isVi ? "Cả ngày" : "Full day")}
                      </span>
                      {item.approver ? ` · ${isVi ? "Duyệt" : "By"}: ${item.approver}` : ""}
                    </div>
                  </div>
                  <span className="font-mono-tabular rounded-full bg-[#FFF0F3] px-2.5 py-1 text-xs font-bold text-[#C42B49]">
                    -{item.days_off.toFixed(2)} {isVi ? "ngày" : "d"}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
