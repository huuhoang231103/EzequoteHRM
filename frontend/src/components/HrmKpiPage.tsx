import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Award, CheckCircle2, Plus, RefreshCw, Send, Trash2 } from "lucide-react";
import {
  createKpiGoal,
  deleteKpiGoal,
  fetchKpiGoals,
  updateKpiGoal,
} from "../api/hrmSuite";
import { fetchHrmEmployees, UnauthorizedError } from "../api/chamcong";
import type { HrmKpiGoal } from "../types/hrmSuite";
import { type HrmEmployeeRecord, isAdminOrHr, type UserInfo } from "../types/attendance";
import type { Lang } from "../i18n";

interface Props {
  lang: Lang;
  user: UserInfo;
  searchQuery: string;
  onUnauthorized: () => void;
}

export const HrmKpiPage: React.FC<Props> = ({
  lang,
  user,
  searchQuery,
  onUnauthorized,
}) => {
  const isEn = lang === "en";
  const canManage = isAdminOrHr(user);

  const [cycle, setCycle] = useState("2026-Q4");
  const [goals, setGoals] = useState<HrmKpiGoal[]>([]);
  const [employees, setEmployees] = useState<HrmEmployeeRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({
    ma_nv: "",
    cycle: "2026-Q4",
    title: "",
    metric_target: "",
    weight: 25,
  });

  const empMap = useMemo(() => {
    const m = new Map<string, HrmEmployeeRecord>();
    employees.forEach((e) => m.set(e.ma_nv.toUpperCase(), e));
    return m;
  }, [employees]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [gList, eList] = await Promise.all([
        fetchKpiGoals({ cycle: cycle || undefined }),
        fetchHrmEmployees().catch(() => [] as HrmEmployeeRecord[]),
      ]);
      setGoals(gList);
      setEmployees(eList);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to load KPI data");
    } finally {
      setLoading(false);
    }
  }, [cycle, onUnauthorized]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return goals;
    return goals.filter((g) => {
      const emp = empMap.get(g.ma_nv.toUpperCase());
      return (
        g.ma_nv.toLowerCase().includes(q) ||
        g.title.toLowerCase().includes(q) ||
        (emp?.ten_nv ?? "").toLowerCase().includes(q)
      );
    });
  }, [goals, searchQuery, empMap]);

  const totalWeight = useMemo(
    () => filtered.reduce((acc, g) => acc + (g.weight || 0), 0),
    [filtered]
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await createKpiGoal({
        ...form,
        metric_target: form.metric_target || null,
      });
      setShowModal(false);
      setForm({ ma_nv: "", cycle, title: "", metric_target: "", weight: 25 });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    }
  };

  const handleScoreUpdate = async (
    g: HrmKpiGoal,
    patch: { self_score?: number; manager_score?: number; status?: string }
  ) => {
    try {
      await updateKpiGoal(g.id, patch);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[18px] border border-[#E4E7F0] bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <Award className="h-4 w-4 text-[#7C3AED]" />
            <span className="text-sm font-bold text-[#111528]">
              {isEn ? "Appraisal Cycle:" : "Chu kỳ đánh giá:"}
            </span>
          </div>
          <select
            value={cycle}
            onChange={(e) => setCycle(e.target.value)}
            className="rounded-xl border border-[#E4E7F0] bg-[#F8FAFC] px-3 py-1.5 text-xs font-bold text-[#111528]"
          >
            <option value="2026-Q4">2026-Q4</option>
            <option value="2026-Q3">2026-Q3</option>
            <option value="2026-Q2">2026-Q2</option>
            <option value="2026-Q1">2026-Q1</option>
            <option value="">{isEn ? "All Cycles" : "Tất cả chu kỳ"}</option>
          </select>
          <span className="rounded-full bg-[#F3E8FF] px-3 py-1 font-mono-tabular text-xs font-bold text-[#6B21A8]">
            {isEn ? "Total Weight:" : "Tổng trọng số:"} {totalWeight}%
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadAll}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E4E7F0] px-3 py-1.5 text-xs font-semibold text-[#5A6178]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            {isEn ? "Refresh" : "Làm mới"}
          </button>
          {canManage && (
            <button
              type="button"
              onClick={() => {
                setForm((f) => ({ ...f, cycle: cycle || "2026-Q4" }));
                setShowModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#2F5BFF] px-3.5 py-1.5 text-xs font-bold text-white shadow-xs hover:brightness-105"
            >
              <Plus className="h-4 w-4" />
              {isEn ? "Add KPI Goal" : "Giao mục tiêu KPI"}
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-[#FF5C7A]/30 bg-[#FF5C7A]/10 px-4 py-2.5 text-xs font-medium text-[#C42B49]">
          {error}
        </div>
      )}

      <div className="rounded-[18px] border border-[#E4E7F0] bg-white p-4 shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E4E7F0] text-[11px] font-semibold text-[#5A6178] uppercase">
                <th className="py-2.5 pr-3">{isEn ? "Employee" : "Nhân viên"}</th>
                <th className="py-2.5 pr-3">{isEn ? "KPI / OKR Goal" : "Mục tiêu KPI / OKR"}</th>
                <th className="py-2.5 pr-3">{isEn ? "Weight" : "Trọng số"}</th>
                <th className="py-2.5 pr-3">{isEn ? "Self Score" : "Tự chấm"}</th>
                <th className="py-2.5 pr-3">{isEn ? "Manager Score" : "QL chấm"}</th>
                <th className="py-2.5 pr-3">{isEn ? "Status" : "Trạng thái"}</th>
                <th className="py-2.5 text-right">{isEn ? "Actions" : "Thao tác"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E7F0]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-[#5A6178]">
                    {isEn ? "No KPI goals found for this cycle." : "Chưa có mục tiêu KPI cho chu kỳ này."}
                  </td>
                </tr>
              ) : (
                filtered.map((g) => {
                  const emp = empMap.get(g.ma_nv.toUpperCase());
                  const isOwn = (user.ma_nv ?? "").toUpperCase() === g.ma_nv.toUpperCase();
                  return (
                    <tr key={g.id} className="hover:bg-[#F9FAFD]">
                      <td className="py-3 pr-3">
                        <div className="font-semibold text-[#111528]">{emp?.ten_nv ?? g.ma_nv}</div>
                        <div className="font-mono-tabular text-[11px] text-[#5A6178]">
                          {g.ma_nv} · {g.cycle}
                        </div>
                      </td>
                      <td className="py-3 pr-3">
                        <div className="font-semibold text-[#111528]">{g.title}</div>
                        {g.metric_target && (
                          <div className="text-[11px] text-[#5A6178]">Target: {g.metric_target}</div>
                        )}
                      </td>
                      <td className="py-3 pr-3 font-mono-tabular font-bold">{g.weight}%</td>
                      <td className="py-3 pr-3">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step={0.5}
                          disabled={!isOwn && !canManage}
                          defaultValue={g.self_score ?? ""}
                          onBlur={(e) => {
                            const v = parseFloat(e.target.value);
                            if (!Number.isNaN(v) && v !== g.self_score) {
                              handleScoreUpdate(g, { self_score: v });
                            }
                          }}
                          className="w-16 rounded-lg border border-[#E4E7F0] px-2 py-1 text-xs font-mono-tabular disabled:bg-[#F8FAFC]"
                          placeholder="0-100"
                        />
                      </td>
                      <td className="py-3 pr-3">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step={0.5}
                          disabled={!canManage}
                          defaultValue={g.manager_score ?? ""}
                          onBlur={(e) => {
                            const v = parseFloat(e.target.value);
                            if (!Number.isNaN(v) && v !== g.manager_score) {
                              handleScoreUpdate(g, { manager_score: v });
                            }
                          }}
                          className="w-16 rounded-lg border border-[#E4E7F0] px-2 py-1 text-xs font-mono-tabular disabled:bg-[#F8FAFC]"
                          placeholder="0-100"
                        />
                      </td>
                      <td className="py-3 pr-3">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            g.status === "Approved"
                              ? "bg-[#E7F9F3] text-[#0E8360]"
                              : g.status === "InReview"
                              ? "bg-[#FFF6D8] text-[#9A6B00]"
                              : "bg-[#F1F5F9] text-[#64748B]"
                          }`}
                        >
                          {g.status}
                        </span>
                      </td>
                      <td className="py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {g.status === "Draft" && (isOwn || canManage) && (
                            <button
                              type="button"
                              onClick={() => handleScoreUpdate(g, { status: "InReview" })}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#EEF2FF] px-2 py-1 text-[11px] font-bold text-[#2F5BFF]"
                            >
                              <Send className="h-3 w-3" />
                              {isEn ? "Submit" : "Gửi duyệt"}
                            </button>
                          )}
                          {g.status !== "Approved" && canManage && (
                            <button
                              type="button"
                              onClick={() => handleScoreUpdate(g, { status: "Approved" })}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#E7F9F3] px-2 py-1 text-[11px] font-bold text-[#0E8360]"
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              {isEn ? "Approve" : "Duyệt"}
                            </button>
                          )}
                          {canManage && (
                            <button
                              type="button"
                              onClick={() => deleteKpiGoal(g.id).then(loadAll)}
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

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1640]/50 p-4">
          <form
            onSubmit={handleCreate}
            className="w-full max-w-md space-y-3 rounded-[18px] bg-white p-5 shadow-xl"
          >
            <h3 className="font-kpi text-base font-bold text-[#111528]">
              {isEn ? "Assign KPI / OKR Goal" : "Giao mục tiêu KPI / OKR"}
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Mã NV *</label>
                <input
                  required
                  list="kpi-emp-list"
                  value={form.ma_nv}
                  onChange={(e) => setForm({ ...form, ma_nv: e.target.value })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                />
                <datalist id="kpi-emp-list">
                  {employees.map((emp) => (
                    <option key={emp.ma_nv} value={emp.ma_nv}>
                      {emp.ten_nv ?? ""}
                    </option>
                  ))}
                </datalist>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Chu kỳ *</label>
                <input
                  required
                  value={form.cycle}
                  onChange={(e) => setForm({ ...form, cycle: e.target.value })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                  placeholder="2026-Q4"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Tên mục tiêu *</label>
              <input
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                placeholder="VD: Hoàn thành 98% báo giá đúng hạn"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Chỉ tiêu đo lường</label>
                <input
                  value={form.metric_target}
                  onChange={(e) => setForm({ ...form, metric_target: e.target.value })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                  placeholder=">= 98% SLA"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Trọng số (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={form.weight}
                  onChange={(e) => setForm({ ...form, weight: Number(e.target.value) || 0 })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                />
              </div>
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
                {isEn ? "Save Goal" : "Lưu mục tiêu"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
