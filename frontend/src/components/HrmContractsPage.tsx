import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckSquare,
  FileSignature,
  Plus,
  RefreshCw,
  Square,
  Trash2,
} from "lucide-react";
import {
  createContract,
  createLifecycleTask,
  deleteContract,
  deleteLifecycleTask,
  fetchContracts,
  fetchLifecycleTasks,
  updateContract,
  updateLifecycleTask,
} from "../api/hrmSuite";
import { fetchHrmEmployees, UnauthorizedError } from "../api/chamcong";
import type { HrmContract, HrmLifecycleTask } from "../types/hrmSuite";
import { type HrmEmployeeRecord, isAdminOrHr, type UserInfo } from "../types/attendance";
import type { Lang } from "../i18n";

interface Props {
  lang: Lang;
  user: UserInfo;
  searchQuery: string;
  onUnauthorized: () => void;
}

function daysUntil(dateStr: string | null): number | null {
  if (!dateStr) return null;
  const target = new Date(dateStr + "T00:00:00");
  if (Number.isNaN(target.getTime())) return null;
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
}

export const HrmContractsPage: React.FC<Props> = ({
  lang,
  user,
  searchQuery,
  onUnauthorized,
}) => {
  const isEn = lang === "en";
  const canEdit = isAdminOrHr(user);

  const [subTab, setSubTab] = useState<"contracts" | "lifecycle">("contracts");
  const [contracts, setContracts] = useState<HrmContract[]>([]);
  const [tasks, setTasks] = useState<HrmLifecycleTask[]>([]);
  const [employees, setEmployees] = useState<HrmEmployeeRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [contractFilter, setContractFilter] = useState<"all" | "active" | "expiring" | "expired">("all");
  const [flowFilter, setFlowFilter] = useState<"all" | "Onboarding" | "Offboarding">("all");

  const [showContractModal, setShowContractModal] = useState(false);
  const [cForm, setCForm] = useState({
    ma_nv: "",
    contract_no: "",
    contract_type: "Fixed1Y",
    start_date: new Date().toISOString().slice(0, 10),
    end_date: "",
    job_title: "",
    department: "",
    work_location: "",
    notes: "",
  });

  const [showTaskModal, setShowTaskModal] = useState(false);
  const [tForm, setTForm] = useState({
    ma_nv: "",
    flow_type: "Onboarding",
    title: "",
    category: "HR",
    due_date: "",
    assignee: "",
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
      const [cList, tList, eList] = await Promise.all([
        fetchContracts(),
        fetchLifecycleTasks(),
        fetchHrmEmployees().catch(() => [] as HrmEmployeeRecord[]),
      ]);
      setContracts(cList);
      setTasks(tList);
      setEmployees(eList);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to load data");
    } finally {
      setLoading(false);
    }
  }, [onUnauthorized]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const filteredContracts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return contracts.filter((c) => {
      const dLeft = daysUntil(c.end_date);
      const isExpired = c.status === "Expired" || (c.status === "Active" && dLeft !== null && dLeft < 0);
      const isExpiring = !isExpired && c.status === "Active" && dLeft !== null && dLeft <= 30;

      if (contractFilter === "expiring" && !isExpiring) return false;
      if (contractFilter === "expired" && !isExpired) return false;
      if (contractFilter === "active" && (isExpired || c.status !== "Active")) return false;

      if (!q) return true;
      const emp = empMap.get(c.ma_nv.toUpperCase());
      return (
        c.ma_nv.toLowerCase().includes(q) ||
        c.contract_no.toLowerCase().includes(q) ||
        (emp?.ten_nv ?? "").toLowerCase().includes(q) ||
        (c.department ?? "").toLowerCase().includes(q)
      );
    });
  }, [contracts, contractFilter, searchQuery, empMap]);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks.filter((t) => {
      if (flowFilter !== "all" && t.flow_type !== flowFilter) return false;
      if (!q) return true;
      const emp = empMap.get(t.ma_nv.toUpperCase());
      return (
        t.ma_nv.toLowerCase().includes(q) ||
        t.title.toLowerCase().includes(q) ||
        (emp?.ten_nv ?? "").toLowerCase().includes(q)
      );
    });
  }, [tasks, flowFilter, searchQuery, empMap]);

  const handleSelectEmployeeForContract = (maNv: string) => {
    const emp = empMap.get(maNv.toUpperCase());
    setCForm((prev) => ({
      ...prev,
      ma_nv: maNv,
      department: emp?.department ?? prev.department,
      work_location: emp?.office ?? prev.work_location,
      job_title: emp?.position_code ?? prev.job_title,
    }));
  };

  const handleCreateContract = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await createContract({
        ...cForm,
        end_date: cForm.end_date || null,
        job_title: cForm.job_title || null,
        department: cForm.department || null,
        work_location: cForm.work_location || null,
        notes: cForm.notes || null,
      });
      setShowContractModal(false);
      setCForm({
        ma_nv: "",
        contract_no: "",
        contract_type: "Fixed1Y",
        start_date: new Date().toISOString().slice(0, 10),
        end_date: "",
        job_title: "",
        department: "",
        work_location: "",
        notes: "",
      });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await createLifecycleTask({
        ...tForm,
        due_date: tForm.due_date || null,
        assignee: tForm.assignee || null,
      });
      setShowTaskModal(false);
      setTForm({
        ma_nv: "",
        flow_type: "Onboarding",
        title: "",
        category: "HR",
        due_date: "",
        assignee: "",
      });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    }
  };

  const handleToggleTask = async (task: HrmLifecycleTask) => {
    if (!canEdit) return;
    try {
      await updateLifecycleTask(task.id, { is_done: !task.is_done });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[18px] border border-[#E4E7F0] bg-white p-4 shadow-xs">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab("contracts")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
              subTab === "contracts"
                ? "bg-[#0B1640] text-white"
                : "bg-[#F5F7FC] text-[#5A6178] hover:text-[#111528]"
            }`}
          >
            <FileSignature className="h-4 w-4" />
            {isEn ? `Contracts (${contracts.length})` : `Hợp đồng lao động (${contracts.length})`}
          </button>
          <button
            type="button"
            onClick={() => setSubTab("lifecycle")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
              subTab === "lifecycle"
                ? "bg-[#0B1640] text-white"
                : "bg-[#F5F7FC] text-[#5A6178] hover:text-[#111528]"
            }`}
          >
            <CheckSquare className="h-4 w-4" />
            {isEn ? `Onboarding / Offboarding (${tasks.length})` : `Onboarding / Bàn giao (${tasks.length})`}
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadAll}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E4E7F0] bg-white px-3 py-2 text-xs font-semibold text-[#5A6178] hover:text-[#111528]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            {isEn ? "Refresh" : "Làm mới"}
          </button>
          {canEdit && (
            <button
              type="button"
              onClick={() =>
                subTab === "contracts" ? setShowContractModal(true) : setShowTaskModal(true)
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#2F5BFF] px-4 py-2 text-xs font-bold text-white shadow-xs hover:brightness-105"
            >
              <Plus className="h-4 w-4" />
              {subTab === "contracts"
                ? isEn ? "New Contract" : "Tạo hợp đồng"
                : isEn ? "New Checklist Task" : "Thêm đầu việc"}
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-[#FF5C7A]/30 bg-[#FF5C7A]/10 px-4 py-2.5 text-xs font-medium text-[#C42B49]">
          {error}
        </div>
      )}

      {subTab === "contracts" && (
        <div className="rounded-[18px] border border-[#E4E7F0] bg-white p-4 shadow-xs">
          <div className="mb-4 flex flex-wrap gap-1.5">
            {(
              [
                ["all", isEn ? "All" : "Tất cả"],
                ["active", isEn ? "Active" : "Đang hiệu lực"],
                ["expiring", isEn ? "Expiring ≤ 30d" : "Sắp hết hạn ≤ 30 ngày"],
                ["expired", isEn ? "Expired" : "Đã hết hạn"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setContractFilter(k)}
                className={`rounded-full px-3 py-1 text-xs font-semibold ${
                  contractFilter === k
                    ? "bg-[#2F5BFF] text-white"
                    : "bg-[#F5F7FC] text-[#5A6178] hover:text-[#111528]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E4E7F0] text-[11px] font-semibold text-[#5A6178] uppercase">
                  <th className="py-2.5 pr-3">{isEn ? "Contract No" : "Số HĐ"}</th>
                  <th className="py-2.5 pr-3">{isEn ? "Employee" : "Nhân viên"}</th>
                  <th className="py-2.5 pr-3">{isEn ? "Type" : "Loại HĐ"}</th>
                  <th className="py-2.5 pr-3">{isEn ? "Period" : "Thời hạn"}</th>
                  <th className="py-2.5 pr-3">{isEn ? "Dept / Location" : "Bộ phận / VP"}</th>
                  <th className="py-2.5 pr-3">{isEn ? "Status" : "Trạng thái"}</th>
                  {canEdit && <th className="py-2.5 text-right">{isEn ? "Actions" : "Thao tác"}</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E7F0]">
                {filteredContracts.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-[#5A6178]">
                      {isEn ? "No contracts found." : "Chưa có dữ liệu hợp đồng lao động."}
                    </td>
                  </tr>
                ) : (
                  filteredContracts.map((c) => {
                    const emp = empMap.get(c.ma_nv.toUpperCase());
                    const dLeft = daysUntil(c.end_date);
                    const isExpired = c.status === "Expired" || (c.status === "Active" && dLeft !== null && dLeft < 0);
                    const isExpiring = !isExpired && c.status === "Active" && dLeft !== null && dLeft <= 30;
                    return (
                      <tr key={c.id} className="hover:bg-[#F9FAFD]">
                        <td className="py-3 pr-3 font-mono-tabular font-bold text-[#111528]">{c.contract_no}</td>
                        <td className="py-3 pr-3">
                          <div className="font-semibold text-[#111528]">{emp?.ten_nv ?? c.ma_nv}</div>
                          <div className="font-mono-tabular text-[11px] text-[#5A6178]">{c.ma_nv}</div>
                        </td>
                        <td className="py-3 pr-3">{c.contract_type}</td>
                        <td className="py-3 pr-3 font-mono-tabular">
                          <div>{c.start_date} → {c.end_date ?? (isEn ? "Indefinite" : "Không xác định")}</div>
                          {isExpiring && dLeft !== null && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#B45309]">
                              <AlertTriangle className="h-3 w-3" />
                              {isEn ? `${dLeft}d left` : `Còn ${dLeft} ngày`}
                            </span>
                          )}
                        </td>
                        <td className="py-3 pr-3 text-[#5A6178]">
                          {[c.department, c.work_location].filter(Boolean).join(" · ") || "—"}
                        </td>
                        <td className="py-3 pr-3">
                          {isExpired ? (
                            <span className="rounded-full bg-[#FF5C7A]/15 px-2.5 py-0.5 text-[11px] font-bold text-[#C42B49]">
                              {isEn ? "Expired" : "Hết hạn"}
                            </span>
                          ) : isExpiring ? (
                            <span className="rounded-full bg-[#FFF6D8] px-2.5 py-0.5 text-[11px] font-bold text-[#9A6B00]">
                              {isEn ? "Expiring" : "Sắp hết hạn"}
                            </span>
                          ) : (
                            <span className="rounded-full bg-[#E7F9F3] px-2.5 py-0.5 text-[11px] font-bold text-[#0E8360]">
                              {c.status}
                            </span>
                          )}
                        </td>
                        {canEdit && (
                          <td className="py-3 text-right">
                            <div className="inline-flex items-center gap-2">
                              {c.status === "Active" && (
                                <button
                                  type="button"
                                  onClick={() => updateContract(c.id, { status: "Terminated" }).then(loadAll)}
                                  className="rounded-lg border border-[#E4E7F0] px-2 py-1 text-[11px] font-semibold text-[#5A6178] hover:text-[#111528]"
                                >
                                  {isEn ? "Close" : "Thanh lý"}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => deleteContract(c.id).then(loadAll)}
                                className="rounded-lg p-1 text-[#FF5C7A] hover:bg-[#FF5C7A]/10"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === "lifecycle" && (
        <div className="rounded-[18px] border border-[#E4E7F0] bg-white p-4 shadow-xs">
          <div className="mb-4 flex flex-wrap gap-1.5">
            {(["all", "Onboarding", "Offboarding"] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFlowFilter(f)}
                className={`rounded-full px-3 py-1 text-xs font-semibold ${
                  flowFilter === f
                    ? "bg-[#2F5BFF] text-white"
                    : "bg-[#F5F7FC] text-[#5A6178] hover:text-[#111528]"
                }`}
              >
                {f === "all" ? (isEn ? "All" : "Tất cả") : f}
              </button>
            ))}
          </div>

          <div className="space-y-2">
            {filteredTasks.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#5A6178]">
                {isEn ? "No checklist tasks yet." : "Chưa có đầu việc Onboarding / Offboarding."}
              </div>
            ) : (
              filteredTasks.map((task) => {
                const emp = empMap.get(task.ma_nv.toUpperCase());
                return (
                  <div
                    key={task.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[#E4E7F0] px-3.5 py-2.5 hover:bg-[#F9FAFD]"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <button
                        type="button"
                        disabled={!canEdit}
                        onClick={() => handleToggleTask(task)}
                        className="text-[#2F5BFF] disabled:opacity-50"
                      >
                        {task.is_done ? (
                          <CheckSquare className="h-4 w-4 text-[#22C997]" />
                        ) : (
                          <Square className="h-4 w-4" />
                        )}
                      </button>
                      <div className="min-w-0">
                        <div
                          className={`text-xs font-semibold ${
                            task.is_done ? "line-through text-[#8B92A8]" : "text-[#111528]"
                          }`}
                        >
                          {task.title}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[#5A6178]">
                          <span className="font-semibold text-[#2F5BFF]">
                            {emp?.ten_nv ?? task.ma_nv} ({task.ma_nv})
                          </span>
                          <span className="rounded bg-[#EEF2FF] px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold text-[#2F5BFF]">
                            {task.flow_type}
                          </span>
                          <span className="rounded bg-[#F5F7FC] px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold">
                            {task.category}
                          </span>
                          {task.due_date && <span>Hạn: {task.due_date}</span>}
                          {task.assignee && <span>Phụ trách: {task.assignee}</span>}
                        </div>
                      </div>
                    </div>

                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => deleteLifecycleTask(task.id).then(loadAll)}
                        className="rounded-lg p-1.5 text-[#FF5C7A] hover:bg-[#FF5C7A]/10"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {showContractModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1640]/50 p-4">
          <form
            onSubmit={handleCreateContract}
            className="w-full max-w-lg space-y-3 rounded-[18px] bg-white p-5 shadow-xl"
          >
            <h3 className="font-kpi text-base font-bold text-[#111528]">
              {isEn ? "Create Employment Contract" : "Tạo hợp đồng lao động"}
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">
                  {isEn ? "Employee ID *" : "Mã nhân viên *"}
                </label>
                <input
                  required
                  list="hrm-emp-list"
                  value={cForm.ma_nv}
                  onChange={(e) => handleSelectEmployeeForContract(e.target.value)}
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                  placeholder="VD: EZ001"
                />
                <datalist id="hrm-emp-list">
                  {employees.map((emp) => (
                    <option key={emp.ma_nv} value={emp.ma_nv}>
                      {emp.ten_nv ?? ""}
                    </option>
                  ))}
                </datalist>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">
                  {isEn ? "Contract No *" : "Số hợp đồng *"}
                </label>
                <input
                  required
                  value={cForm.contract_no}
                  onChange={(e) => setCForm({ ...cForm, contract_no: e.target.value })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                  placeholder="HDLD-2026/001"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">
                  {isEn ? "Contract Type" : "Loại hợp đồng"}
                </label>
                <select
                  value={cForm.contract_type}
                  onChange={(e) => setCForm({ ...cForm, contract_type: e.target.value })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                >
                  <option value="Probation">Thử việc (Probation)</option>
                  <option value="Fixed1Y">Xác định thời hạn 1 năm</option>
                  <option value="Fixed3Y">Xác định thời hạn 3 năm</option>
                  <option value="Indefinite">Không xác định thời hạn</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">
                  {isEn ? "Job Title" : "Chức danh"}
                </label>
                <input
                  value={cForm.job_title}
                  onChange={(e) => setCForm({ ...cForm, job_title: e.target.value })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">
                  {isEn ? "Start Date *" : "Ngày hiệu lực *"}
                </label>
                <input
                  required
                  type="date"
                  value={cForm.start_date}
                  onChange={(e) => setCForm({ ...cForm, start_date: e.target.value })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">
                  {isEn ? "End Date" : "Ngày hết hạn"}
                </label>
                <input
                  type="date"
                  value={cForm.end_date}
                  onChange={(e) => setCForm({ ...cForm, end_date: e.target.value })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">
                  {isEn ? "Department" : "Phòng ban"}
                </label>
                <input
                  value={cForm.department}
                  onChange={(e) => setCForm({ ...cForm, department: e.target.value })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">
                  {isEn ? "Work Location" : "Văn phòng"}
                </label>
                <input
                  value={cForm.work_location}
                  onChange={(e) => setCForm({ ...cForm, work_location: e.target.value })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowContractModal(false)}
                className="rounded-xl border border-[#E4E7F0] px-4 py-2 text-xs font-semibold text-[#5A6178]"
              >
                {isEn ? "Cancel" : "Hủy"}
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#2F5BFF] px-4 py-2 text-xs font-bold text-white"
              >
                {isEn ? "Save Contract" : "Lưu hợp đồng"}
              </button>
            </div>
          </form>
        </div>
      )}

      {showTaskModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1640]/50 p-4">
          <form
            onSubmit={handleCreateTask}
            className="w-full max-w-md space-y-3 rounded-[18px] bg-white p-5 shadow-xl"
          >
            <h3 className="font-kpi text-base font-bold text-[#111528]">
              {isEn ? "Add Onboarding / Offboarding Task" : "Thêm đầu việc tiếp nhận / bàn giao"}
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">
                  {isEn ? "Employee ID *" : "Mã NV *"}
                </label>
                <input
                  required
                  list="hrm-emp-list"
                  value={tForm.ma_nv}
                  onChange={(e) => setTForm({ ...tForm, ma_nv: e.target.value })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Flow</label>
                <select
                  value={tForm.flow_type}
                  onChange={(e) => setTForm({ ...tForm, flow_type: e.target.value })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                >
                  <option value="Onboarding">Onboarding</option>
                  <option value="Offboarding">Offboarding</option>
                </select>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">
                {isEn ? "Task Title *" : "Tên đầu việc *"}
              </label>
              <input
                required
                value={tForm.title}
                onChange={(e) => setTForm({ ...tForm, title: e.target.value })}
                className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                placeholder="VD: Cấp laptop & tài khoản email công ty"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Nhóm</label>
                <select
                  value={tForm.category}
                  onChange={(e) => setTForm({ ...tForm, category: e.target.value })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-2.5 py-2 text-xs"
                >
                  <option value="HR">HR</option>
                  <option value="IT">IT</option>
                  <option value="Admin">Admin</option>
                  <option value="Manager">Manager</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Hạn xử lý</label>
                <input
                  type="date"
                  value={tForm.due_date}
                  onChange={(e) => setTForm({ ...tForm, due_date: e.target.value })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-2.5 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Phụ trách</label>
                <input
                  value={tForm.assignee}
                  onChange={(e) => setTForm({ ...tForm, assignee: e.target.value })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-2.5 py-2 text-xs"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowTaskModal(false)}
                className="rounded-xl border border-[#E4E7F0] px-4 py-2 text-xs font-semibold text-[#5A6178]"
              >
                {isEn ? "Cancel" : "Hủy"}
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#2F5BFF] px-4 py-2 text-xs font-bold text-white"
              >
                {isEn ? "Save Task" : "Lưu đầu việc"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
