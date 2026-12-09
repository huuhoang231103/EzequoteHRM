import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Lock,
} from "lucide-react";
import { fetchHrmOvertime, UnauthorizedError } from "../api/chamcong";
import type { Lang } from "../i18n";
import type { HrmOvertimeRecord } from "../types/attendance";

interface HrmOvertimePageProps {
  lang: Lang;
  searchQuery: string;
  onUnauthorized: () => void;
}

type OtFilter = "ALL" | "APPROVED" | "PENDING";

function normalizeSearch(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase();
}

export const HrmOvertimePage: React.FC<HrmOvertimePageProps> = ({
  lang,
  searchQuery,
  onUnauthorized,
}) => {
  const isVi = lang === "vi";
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [rows, setRows] = useState<HrmOvertimeRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<OtFilter>("ALL");
  const [page, setPage] = useState(1);
  const pageSize = 50;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchHrmOvertime({ year, month });
      setRows(data);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to load overtime");
    } finally {
      setLoading(false);
    }
  }, [year, month, onUnauthorized]);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = normalizeSearch(searchQuery.trim());
    return rows.filter((r) => {
      if (filter === "APPROVED" && !r.approved) return false;
      if (filter === "PENDING" && r.approved) return false;
      if (!q) return true;
      return (
        normalizeSearch(r.ma_nv).includes(q) ||
        normalizeSearch(r.ten_nv ?? "").includes(q) ||
        normalizeSearch(r.ten_eng ?? "").includes(q) ||
        normalizeSearch(r.department ?? "").includes(q) ||
        normalizeSearch(r.group_code ?? "").includes(q) ||
        r.ot_date.includes(q)
      );
    });
  }, [rows, filter, searchQuery]);

  useEffect(() => {
    setPage(1);
  }, [searchQuery, filter, year, month]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, safePage]);

  const approvedCount = useMemo(
    () => rows.filter((r) => r.approved).length,
    [rows]
  );
  const uniqueStaff = useMemo(
    () => new Set(filtered.map((r) => r.ma_nv)).size,
    [filtered]
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-[18px] border border-[#E4E7F0] bg-white p-4 shadow-[0_6px_24px_rgba(11,22,64,0.05)]">
          <div className="mb-2 flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5A6178]">
              <Calendar className="h-3.5 w-3.5 text-[#2F5BFF]" />
              {isVi ? "Kỳ tăng ca" : "OT Period"}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-[#22C997]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#128562]">
              <Lock className="h-3 w-3" />
              {isVi ? "Chỉ đọc" : "Read-only"}
            </span>
          </div>
          <div className="flex items-center gap-2">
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
            {isVi ? "Lượt đăng ký OT" : "OT Registrations"}
          </div>
          <div className="font-kpi mt-1 text-2xl font-bold text-[#111528]">
            {filtered.length}
          </div>
          <div className="mt-1 text-xs text-[#128562]">
            {approvedCount} {isVi ? "đã duyệt" : "approved"}
          </div>
        </div>

        <div className="rounded-[18px] border border-[#E4E7F0] bg-white p-4 shadow-[0_6px_24px_rgba(11,22,64,0.05)]">
          <div className="text-xs font-semibold text-[#5A6178]">
            {isVi ? "Số nhân sự đăng ký" : "Unique Staff"}
          </div>
          <div className="font-kpi mt-1 text-2xl font-bold text-[#2F5BFF]">
            {uniqueStaff}
          </div>
          <div className="mt-1 text-xs text-[#5A6178]">
            {isVi ? `Tháng ${month}/${year}` : `${month}/${year}`}
          </div>
        </div>
      </div>

      <div className="rounded-[18px] border border-[#E4E7F0] bg-white p-5 shadow-[0_6px_24px_rgba(11,22,64,0.05)]">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          {(
            [
              { id: "ALL", label: isVi ? `Tất cả (${rows.length})` : `All (${rows.length})` },
              {
                id: "APPROVED",
                label: isVi ? `Đã duyệt (${approvedCount})` : `Approved (${approvedCount})`,
              },
              {
                id: "PENDING",
                label: isVi
                  ? `Chờ / Khác (${rows.length - approvedCount})`
                  : `Pending (${rows.length - approvedCount})`,
              },
            ] as { id: OtFilter; label: string }[]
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

        {error && (
          <div className="mb-4 rounded-xl border border-[#FF5C7A]/30 bg-[#FF5C7A]/10 px-4 py-2.5 text-xs font-medium text-[#C42B49]">
            {error}
          </div>
        )}

        {loading ? (
          <div className="py-14 text-center text-sm text-[#5A6178]">
            {isVi ? "Đang tải dữ liệu tăng ca..." : "Loading overtime records..."}
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-14 text-center text-sm text-[#5A6178]">
            {isVi
              ? "Không có dữ liệu đăng ký OT trong kỳ đã chọn."
              : "No overtime registrations found in this period."}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead>
                <tr className="border-b border-[#E4E7F0] text-[11px] font-semibold tracking-wider text-[#5A6178] uppercase">
                  <th className="py-2.5 pr-3">{isVi ? "Nhân viên" : "Employee"}</th>
                  <th className="py-2.5 px-3">{isVi ? "Phòng ban / Nhóm" : "Dept / Group"}</th>
                  <th className="py-2.5 px-3">{isVi ? "Văn phòng" : "Office"}</th>
                  <th className="py-2.5 px-3">{isVi ? "Ngày OT" : "OT Date"}</th>
                  <th className="py-2.5 pl-3 text-right">{isVi ? "Trạng thái" : "Status"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F2F8]">
                {paged.map((r) => (
                  <tr key={r.uuid} className="hover:bg-[#F8FAFF]">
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
                      </div>
                    </td>
                    <td className="py-3 px-3 text-xs text-[#111528]">
                      <div>{r.department || "—"}</div>
                      {r.group_code && (
                        <div className="text-[#5A6178]">{r.group_code}</div>
                      )}
                    </td>
                    <td className="py-3 px-3 text-xs text-[#5A6178]">
                      {r.office || "—"}
                    </td>
                    <td className="font-mono-tabular py-3 px-3 text-xs font-semibold text-[#111528]">
                      {r.ot_date}
                    </td>
                    <td className="py-3 pl-3 text-right">
                      {r.approved ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#22C997]/15 px-2.5 py-0.5 text-xs font-semibold text-[#128562]">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {isVi ? "Đã duyệt" : "Approved"}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#F5F7FC] px-2.5 py-0.5 text-xs font-semibold text-[#5A6178]">
                          <Clock3 className="h-3.5 w-3.5" />
                          {isVi ? "Chờ / Khác" : "Pending"}
                        </span>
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
    </div>
  );
};
