import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  BarChart3,
  Check,
  FilePlus2,
  RefreshCw,
  Trash2,
  TrendingUp,
  X,
} from "lucide-react";
import {
  createLeaveRequest,
  deleteLeaveRequest,
  fetchLeaveRequests,
  reviewLeaveRequest,
} from "../api/attendanceSuite";
import { UnauthorizedError } from "../api/chamcong";
import type { HrmLeaveRequest } from "../types/attendanceSuite";
import {
  type FormFillRecord,
  isAdminOrHr,
  isLeaderOrAbove,
  type UserInfo,
} from "../types/attendance";
import type { Lang } from "../i18n";

interface Props {
  lang: Lang;
  user: UserInfo;
  approvedForms: FormFillRecord[];
  onUnauthorized: () => void;
}

const REQUEST_TYPES = [
  { key: "AnnualLeave", vi: "Nghỉ phép năm", en: "Annual Leave" },
  { key: "UnpaidLeave", vi: "Nghỉ không lương", en: "Unpaid Leave" },
  { key: "SickLeave", vi: "Nghỉ ốm / Thai sản", en: "Sick Leave" },
  { key: "LateArrival", vi: "Xin đi trễ", en: "Late Arrival" },
  { key: "EarlyLeave", vi: "Xin về sớm", en: "Early Leave" },
  { key: "GoOut", vi: "Ra ngoài giờ làm", en: "Go Out" },
  { key: "Overtime", vi: "Đăng ký Tăng ca (OT)", en: "Overtime (OT)" },
];

export const LeaveRequestsSection: React.FC<Props> = ({
  lang,
  user,
  approvedForms,
  onUnauthorized,
}) => {
  const isEn = lang === "en";
  const canApprove = isLeaderOrAbove(user);
  const isAdmin = isAdminOrHr(user);

  const [requests, setRequests] = useState<HrmLeaveRequest[]>([]);
  const [statusFilter, setStatusFilter] = useState<"all" | "Pending" | "Approved" | "Rejected">("all");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({
    request_type: "AnnualLeave",
    from_date: new Date().toISOString().slice(0, 10),
    to_date: new Date().toISOString().slice(0, 10),
    session: "FullDay",
    days_or_hours: 1,
    reason: "",
  });

  const loadRequests = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchLeaveRequests();
      setRequests(list);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to load leave requests");
    } finally {
      setLoading(false);
    }
  }, [onUnauthorized]);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  const filteredRequests = useMemo(() => {
    if (statusFilter === "all") return requests;
    return requests.filter((r) => r.status === statusFilter);
  }, [requests, statusFilter]);

  // Chart 1: Leave by Department (Bar Chart) combining tblFormFill + Approved portal requests
  const byDeptData = useMemo(() => {
    const map = new Map<string, number>();
    approvedForms.forEach((f) => {
      const dept = (f.team || f.office || (isEn ? "Other" : "Khác")).trim();
      const val = Number(f.total_day_off) || 0;
      if (val > 0) map.set(dept, (map.get(dept) || 0) + val);
    });
    requests
      .filter((r) => r.status === "Approved" && r.request_type.includes("Leave"))
      .forEach((r) => {
        const dept = (r.department || (isEn ? "Other" : "Khác")).trim();
        map.set(dept, (map.get(dept) || 0) + (r.days_or_hours || 1));
      });
    return Array.from(map.entries())
      .map(([name, value]) => ({ name, value: Number(value.toFixed(1)) }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 7);
  }, [approvedForms, requests, isEn]);

  // Chart 2: Leave over Time (Line/Area Chart)
  const byDateData = useMemo(() => {
    const map = new Map<string, number>();
    approvedForms.forEach((f) => {
      const d = f.from_date?.slice(0, 10);
      const val = Number(f.total_day_off) || 0;
      if (d && val > 0) map.set(d, (map.get(d) || 0) + val);
    });
    requests
      .filter((r) => r.status === "Approved" && r.request_type.includes("Leave"))
      .forEach((r) => {
        const d = r.from_date?.slice(0, 10);
        if (d) map.set(d, (map.get(d) || 0) + (r.days_or_hours || 1));
      });
    return Array.from(map.entries())
      .map(([date, value]) => ({ date, value: Number(value.toFixed(1)) }))
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-10);
  }, [approvedForms, requests]);

  const maxDeptVal = Math.max(...byDeptData.map((d) => d.value), 1);
  const maxDateVal = Math.max(...byDateData.map((d) => d.value), 1);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await createLeaveRequest({
        ...form,
        reason: form.reason || null,
      });
      setShowModal(false);
      setForm({
        request_type: "AnnualLeave",
        from_date: new Date().toISOString().slice(0, 10),
        to_date: new Date().toISOString().slice(0, 10),
        session: "FullDay",
        days_or_hours: 1,
        reason: "",
      });
      await loadRequests();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    }
  };

  const typeLabel = (key: string) => {
    const found = REQUEST_TYPES.find((t) => t.key === key);
    return found ? (isEn ? found.en : found.vi) : key;
  };

  return (
    <div className="space-y-4">
      {/* 2 Visual Analytics Charts (AMIS Style) */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {/* Chart 1: Leave by Department */}
        <div className="rounded-[18px] border border-[#E4E7F0] bg-white p-4 shadow-xs">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-[#2F5BFF]" />
              <span className="text-xs font-bold text-[#111528]">
                {isEn ? "Leave by Department" : "Tình hình nghỉ theo phòng ban"}
              </span>
            </div>
            <span className="text-[11px] text-[#5A6178]">
              {isEn ? "Total days off" : "Tổng ngày nghỉ"}
            </span>
          </div>
          {byDeptData.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#8B92A8]">
              {isEn ? "No leave data in selected period." : "Chưa có dữ liệu nghỉ phép trong kỳ."}
            </div>
          ) : (
            <div className="flex h-36 items-end justify-around gap-2 pt-4">
              {byDeptData.map((d) => {
                const pct = Math.max((d.value / maxDeptVal) * 100, 8);
                return (
                  <div key={d.name} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                    <span className="font-mono-tabular text-[10px] font-bold text-[#111528]">
                      {d.value}
                    </span>
                    <div
                      className="w-full max-w-[32px] rounded-t-lg bg-gradient-to-t from-[#2F5BFF] to-[#60A5FA] transition-all"
                      style={{ height: `${pct}%` }}
                    />
                    <span className="w-full truncate text-center text-[10px] font-medium text-[#5A6178]">
                      {d.name}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Chart 2: Leave over Time */}
        <div className="rounded-[18px] border border-[#E4E7F0] bg-white p-4 shadow-xs">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-[#F59E0B]" />
              <span className="text-xs font-bold text-[#111528]">
                {isEn ? "Leave Trend Over Time" : "Tình hình nghỉ theo thời gian"}
              </span>
            </div>
            <span className="text-[11px] text-[#5A6178]">
              {isEn ? "Days off / date" : "Ngày nghỉ / ngày"}
            </span>
          </div>
          {byDateData.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#8B92A8]">
              {isEn ? "No trend data in selected period." : "Chưa có dữ liệu biểu đồ trong kỳ."}
            </div>
          ) : (
            <div className="h-36 w-full">
              <svg viewBox="0 0 360 120" className="h-full w-full overflow-visible">
                {(() => {
                  const pts = byDateData.map((d, idx) => {
                    const x =
                      byDateData.length === 1
                        ? 180
                        : 20 + (idx / (byDateData.length - 1)) * 320;
                    const y = 95 - (d.value / maxDateVal) * 75;
                    return { x, y, ...d };
                  });
                  const linePath = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ");
                  const areaPath =
                    pts.length > 1
                      ? `${linePath} L ${pts[pts.length - 1].x} 95 L ${pts[0].x} 95 Z`
                      : "";
                  return (
                    <>
                      {areaPath && (
                        <path d={areaPath} fill="#FFC93C" fillOpacity="0.22" />
                      )}
                      {pts.length > 1 && (
                        <path
                          d={linePath}
                          fill="none"
                          stroke="#F59E0B"
                          strokeWidth="2.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      )}
                      {pts.map((p) => (
                        <g key={p.date}>
                          <circle cx={p.x} cy={p.y} r="3.5" fill="#F59E0B" />
                          <text
                            x={p.x}
                            y={p.y - 7}
                            textAnchor="middle"
                            className="fill-[#111528] text-[9px] font-bold"
                          >
                            {p.value}
                          </text>
                          <text
                            x={p.x}
                            y={112}
                            textAnchor="middle"
                            className="fill-[#5A6178] text-[8px]"
                          >
                            {p.date.slice(5)}
                          </text>
                        </g>
                      ))}
                    </>
                  );
                })()}
              </svg>
            </div>
          )}
        </div>
      </div>

      {/* Portal Leave Requests (Create & Approve) */}
      <div className="rounded-[18px] border border-[#E4E7F0] bg-white p-4 shadow-xs">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-bold text-[#111528]">
              {isEn ? "Online Leave & Request Portal" : "Đơn từ trực tuyến (Tạo & Duyệt)"}
            </span>
            {(["all", "Pending", "Approved", "Rejected"] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  statusFilter === st
                    ? "bg-[#2F5BFF] text-white"
                    : "bg-[#F5F7FC] text-[#5A6178] hover:text-[#111528]"
                }`}
              >
                {st === "all"
                  ? isEn ? "All" : "Tất cả"
                  : st === "Pending"
                  ? isEn ? "Pending" : "Chờ duyệt"
                  : st === "Approved"
                  ? isEn ? "Approved" : "Đã duyệt"
                  : isEn ? "Rejected" : "Từ chối"}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadRequests}
              disabled={loading}
              className="inline-flex items-center gap-1 rounded-xl border border-[#E4E7F0] px-2.5 py-1.5 text-xs font-semibold text-[#5A6178]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            </button>
            <button
              type="button"
              onClick={() => setShowModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#2F5BFF] px-3.5 py-1.5 text-xs font-bold text-white shadow-xs hover:brightness-105"
            >
              <FilePlus2 className="h-3.5 w-3.5" />
              {isEn ? "New Request" : "Tạo đơn mới"}
            </button>
          </div>
        </div>

        {error && (
          <div className="mb-3 rounded-xl border border-[#FF5C7A]/30 bg-[#FF5C7A]/10 px-3 py-2 text-xs text-[#C42B49]">
            {error}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E4E7F0] text-[11px] font-semibold text-[#5A6178] uppercase">
                <th className="py-2 pr-3">{isEn ? "Employee" : "Nhân viên"}</th>
                <th className="py-2 pr-3">{isEn ? "Type" : "Loại đơn"}</th>
                <th className="py-2 pr-3">{isEn ? "Period" : "Thời gian"}</th>
                <th className="py-2 pr-3">{isEn ? "Reason" : "Lý do"}</th>
                <th className="py-2 pr-3">{isEn ? "Status" : "Trạng thái"}</th>
                <th className="py-2 text-right">{isEn ? "Actions" : "Thao tác"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E7F0]">
              {filteredRequests.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-[#5A6178]">
                    {isEn ? "No online requests yet." : "Chưa có đơn từ trực tuyến nào."}
                  </td>
                </tr>
              ) : (
                filteredRequests.map((r) => {
                  const isOwnPending =
                    r.status === "Pending" &&
                    (user.ma_nv ?? "").toUpperCase() === r.ma_nv.toUpperCase();
                  return (
                    <tr key={r.id} className="hover:bg-[#F9FAFD]">
                      <td className="py-2.5 pr-3">
                        <div className="font-semibold text-[#111528]">
                          {r.employee_name || r.ma_nv}
                        </div>
                        <div className="font-mono-tabular text-[11px] text-[#5A6178]">
                          {r.ma_nv}
                          {r.department ? ` · ${r.department}` : ""}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3">
                        <span className="font-semibold text-[#2F5BFF]">
                          {typeLabel(r.request_type)}
                        </span>
                        <div className="text-[11px] text-[#5A6178]">
                          {r.session} ({r.days_or_hours})
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 font-mono-tabular">
                        {r.from_date} → {r.to_date}
                      </td>
                      <td className="max-w-[220px] truncate py-2.5 pr-3 text-[#5A6178]">
                        {r.reason || "—"}
                      </td>
                      <td className="py-2.5 pr-3">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            r.status === "Approved"
                              ? "bg-[#E7F9F3] text-[#0E8360]"
                              : r.status === "Rejected"
                              ? "bg-[#FEE2E2] text-[#B91C1C]"
                              : "bg-[#FFF6D8] text-[#9A6B00]"
                          }`}
                        >
                          {r.status}
                        </span>
                      </td>
                      <td className="py-2.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {canApprove && r.status === "Pending" && (
                            <>
                              <button
                                type="button"
                                onClick={() => reviewLeaveRequest(r.id, "Approved").then(loadRequests)}
                                className="inline-flex items-center gap-1 rounded-lg bg-[#E7F9F3] px-2 py-1 text-[11px] font-bold text-[#0E8360] hover:brightness-95"
                              >
                                <Check className="h-3 w-3" />
                                {isEn ? "Approve" : "Duyệt"}
                              </button>
                              <button
                                type="button"
                                onClick={() => reviewLeaveRequest(r.id, "Rejected").then(loadRequests)}
                                className="inline-flex items-center gap-1 rounded-lg bg-[#FEE2E2] px-2 py-1 text-[11px] font-bold text-[#B91C1C] hover:brightness-95"
                              >
                                <X className="h-3 w-3" />
                                {isEn ? "Reject" : "Từ chối"}
                              </button>
                            </>
                          )}
                          {(isAdmin || isOwnPending) && (
                            <button
                              type="button"
                              onClick={() => deleteLeaveRequest(r.id).then(loadRequests)}
                              className="rounded-lg p-1 text-[#FF5C7A] hover:bg-[#FF5C7A]/10"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal: Create Leave Request */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1640]/50 p-4">
          <form
            onSubmit={handleSubmit}
            className="w-full max-w-md space-y-3 rounded-[18px] bg-white p-5 shadow-xl"
          >
            <h3 className="font-kpi text-base font-bold text-[#111528]">
              {isEn ? "Submit Leave / Attendance Request" : "Tạo đơn nghỉ phép / giải trình"}
            </h3>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Loại đơn *</label>
              <select
                value={form.request_type}
                onChange={(e) => setForm({ ...form, request_type: e.target.value })}
                className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
              >
                {REQUEST_TYPES.map((t) => (
                  <option key={t.key} value={t.key}>
                    {isEn ? t.en : t.vi}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Từ ngày *</label>
                <input
                  required
                  type="date"
                  value={form.from_date}
                  onChange={(e) => setForm({ ...form, from_date: e.target.value })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Đến ngày *</label>
                <input
                  required
                  type="date"
                  value={form.to_date}
                  onChange={(e) => setForm({ ...form, to_date: e.target.value })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Ca / Buổi</label>
                <select
                  value={form.session}
                  onChange={(e) => setForm({ ...form, session: e.target.value })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                >
                  <option value="FullDay">Cả ngày (FullDay)</option>
                  <option value="Morning">Buổi sáng (Morning)</option>
                  <option value="Afternoon">Buổi chiều (Afternoon)</option>
                  <option value="Hours">Theo giờ (Hours)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Số ngày / giờ</label>
                <input
                  type="number"
                  step={0.5}
                  min={0.5}
                  value={form.days_or_hours}
                  onChange={(e) => setForm({ ...form, days_or_hours: Number(e.target.value) || 1 })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Lý do</label>
              <textarea
                rows={2}
                value={form.reason}
                onChange={(e) => setForm({ ...form, reason: e.target.value })}
                className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                placeholder="Nhập lý do nghỉ phép / đi trễ / tăng ca..."
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="rounded-xl border border-[#E4E7F0] px-4 py-2 text-xs font-semibold text-[#5A6178]"
              >
                {isEn ? "Cancel" : "Hủy"}
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#2F5BFF] px-4 py-2 text-xs font-bold text-white"
              >
                {isEn ? "Submit" : "Gửi đơn"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
