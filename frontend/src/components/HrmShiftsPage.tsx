import React, { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarRange, Clock, Plus, RefreshCw, Trash2 } from "lucide-react";
import {
  createShift,
  createShiftAssignment,
  deleteShift,
  deleteShiftAssignment,
  fetchShiftAssignments,
  fetchShifts,
} from "../api/attendanceSuite";
import { fetchHrmEmployees, UnauthorizedError } from "../api/chamcong";
import type { HrmShift, HrmShiftAssignment } from "../types/attendanceSuite";
import {
  type HrmEmployeeRecord,
  isAdminOrHr,
  isLeaderOrAbove,
  type UserInfo,
} from "../types/attendance";
import type { Lang } from "../i18n";

interface Props {
  lang: Lang;
  user: UserInfo;
  searchQuery: string;
  onUnauthorized: () => void;
}

const WEEKDAYS = [
  { key: "Mon", vi: "Thứ 2", en: "Mon" },
  { key: "Tue", vi: "Thứ 3", en: "Tue" },
  { key: "Wed", vi: "Thứ 4", en: "Wed" },
  { key: "Thu", vi: "Thứ 5", en: "Thu" },
  { key: "Fri", vi: "Thứ 6", en: "Fri" },
  { key: "Sat", vi: "Thứ 7", en: "Sat" },
  { key: "Sun", vi: "Chủ nhật", en: "Sun" },
];

export const HrmShiftsPage: React.FC<Props> = ({
  lang,
  user,
  searchQuery,
  onUnauthorized,
}) => {
  const isEn = lang === "en";
  const canManageShifts = isAdminOrHr(user);
  const canAssign = isLeaderOrAbove(user);

  const [subTab, setSubTab] = useState<"roster" | "shifts">("roster");
  const [shifts, setShifts] = useState<HrmShift[]>([]);
  const [assignments, setAssignments] = useState<HrmShiftAssignment[]>([]);
  const [employees, setEmployees] = useState<HrmEmployeeRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [showShiftModal, setShowShiftModal] = useState(false);
  const [sForm, setSForm] = useState({
    code: "",
    name: "",
    start_time: "08:00",
    end_time: "17:00",
    break_minutes: 60,
    days: ["Mon", "Tue", "Wed", "Thu", "Fri"],
    color: "#2F5BFF",
  });

  const [showAssignModal, setShowAssignModal] = useState(false);
  const [aForm, setAForm] = useState({
    shift_id: 0,
    target_type: "Employee" as "Employee" | "Department",
    target_value: "",
    from_date: new Date().toISOString().slice(0, 10),
    to_date: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
    days: ["Mon", "Tue", "Wed", "Thu", "Fri"],
    notes: "",
  });

  const empMap = useMemo(() => {
    const m = new Map<string, HrmEmployeeRecord>();
    employees.forEach((e) => m.set(e.ma_nv.toUpperCase(), e));
    return m;
  }, [employees]);

  const departments = useMemo(() => {
    const s = new Set<string>();
    employees.forEach((e) => {
      if (e.department) s.add(e.department);
    });
    return Array.from(s).sort();
  }, [employees]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [shList, asList, eList] = await Promise.all([
        fetchShifts(),
        fetchShiftAssignments(),
        fetchHrmEmployees().catch(() => [] as HrmEmployeeRecord[]),
      ]);
      setShifts(shList);
      setAssignments(asList);
      setEmployees(eList);
      if (shList.length > 0 && aForm.shift_id === 0) {
        setAForm((prev) => ({ ...prev, shift_id: shList[0].id }));
      }
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to load shifts");
    } finally {
      setLoading(false);
    }
  }, [onUnauthorized, aForm.shift_id]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const filteredAssignments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return assignments;
    return assignments.filter((a) => {
      const emp = a.target_type === "Employee" ? empMap.get(a.target_value.toUpperCase()) : undefined;
      return (
        a.target_value.toLowerCase().includes(q) ||
        (a.shift_name ?? "").toLowerCase().includes(q) ||
        (emp?.ten_nv ?? "").toLowerCase().includes(q)
      );
    });
  }, [assignments, searchQuery, empMap]);

  const toggleDay = (list: string[], key: string) =>
    list.includes(key) ? list.filter((d) => d !== key) : [...list, key];

  const handleCreateShift = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await createShift({
        code: sForm.code,
        name: sForm.name,
        start_time: sForm.start_time,
        end_time: sForm.end_time,
        break_minutes: sForm.break_minutes,
        work_days: sForm.days.join(","),
        color: sForm.color,
      });
      setShowShiftModal(false);
      setSForm({
        code: "",
        name: "",
        start_time: "08:00",
        end_time: "17:00",
        break_minutes: 60,
        days: ["Mon", "Tue", "Wed", "Thu", "Fri"],
        color: "#2F5BFF",
      });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    }
  };

  const handleCreateAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const sid = aForm.shift_id || shifts[0]?.id;
      if (!sid) return;
      await createShiftAssignment({
        shift_id: sid,
        target_type: aForm.target_type,
        target_value: aForm.target_value,
        from_date: aForm.from_date,
        to_date: aForm.to_date,
        days_of_week: aForm.days.join(","),
        notes: aForm.notes || null,
      });
      setShowAssignModal(false);
      setAForm((prev) => ({ ...prev, target_value: "", notes: "" }));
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
            onClick={() => setSubTab("roster")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
              subTab === "roster"
                ? "bg-[#0B1640] text-white"
                : "bg-[#F5F7FC] text-[#5A6178] hover:text-[#111528]"
            }`}
          >
            <CalendarRange className="h-4 w-4" />
            {isEn ? `Shift Roster (${assignments.length})` : `Phân ca làm việc (${assignments.length})`}
          </button>
          <button
            type="button"
            onClick={() => setSubTab("shifts")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
              subTab === "shifts"
                ? "bg-[#0B1640] text-white"
                : "bg-[#F5F7FC] text-[#5A6178] hover:text-[#111528]"
            }`}
          >
            <Clock className="h-4 w-4" />
            {isEn ? `Work Shifts (${shifts.length})` : `Danh mục ca làm việc (${shifts.length})`}
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadAll}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs font-semibold text-[#5A6178]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            {isEn ? "Refresh" : "Làm mới"}
          </button>
          {subTab === "roster" && canAssign && (
            <button
              type="button"
              onClick={() => setShowAssignModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#2F5BFF] px-4 py-2 text-xs font-bold text-white shadow-xs hover:brightness-105"
            >
              <Plus className="h-4 w-4" />
              {isEn ? "Assign Shift" : "Phân ca mới"}
            </button>
          )}
          {subTab === "shifts" && canManageShifts && (
            <button
              type="button"
              onClick={() => setShowShiftModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#2F5BFF] px-4 py-2 text-xs font-bold text-white shadow-xs hover:brightness-105"
            >
              <Plus className="h-4 w-4" />
              {isEn ? "New Shift" : "Thêm ca làm việc"}
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-[#FF5C7A]/30 bg-[#FF5C7A]/10 px-4 py-2.5 text-xs font-medium text-[#C42B49]">
          {error}
        </div>
      )}

      {subTab === "shifts" && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {shifts.map((sh) => (
            <div
              key={sh.id}
              className="rounded-[18px] border border-[#E4E7F0] bg-white p-4 shadow-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className="h-3 w-3 rounded-full"
                    style={{ backgroundColor: sh.color || "#2F5BFF" }}
                  />
                  <span className="font-mono-tabular text-xs font-bold text-[#2F5BFF]">
                    {sh.code}
                  </span>
                  {sh.is_default && (
                    <span className="rounded-full bg-[#EEF2FF] px-2 py-0.5 text-[10px] font-bold text-[#2F5BFF]">
                      Default
                    </span>
                  )}
                </div>
                {canManageShifts && !sh.is_default && (
                  <button
                    type="button"
                    onClick={() => deleteShift(sh.id).then(loadAll)}
                    className="rounded-lg p-1 text-[#FF5C7A] hover:bg-[#FF5C7A]/10"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <h4 className="mt-2 font-kpi text-sm font-bold text-[#111528]">{sh.name}</h4>
              <div className="mt-2 font-mono-tabular text-xs font-semibold text-[#111528]">
                {sh.start_time} – {sh.end_time}{" "}
                <span className="font-normal text-[#5A6178]">
                  ({isEn ? "Break" : "Nghỉ trưa"} {sh.break_minutes}p)
                </span>
              </div>
              <div className="mt-2 flex flex-wrap gap-1">
                {sh.work_days.split(",").filter(Boolean).map((d) => (
                  <span
                    key={d}
                    className="rounded-md bg-[#F5F7FC] px-2 py-0.5 text-[10px] font-semibold text-[#5A6178]"
                  >
                    {d}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {subTab === "roster" && (
        <div className="rounded-[18px] border border-[#E4E7F0] bg-white p-4 shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E4E7F0] text-[11px] font-semibold text-[#5A6178] uppercase">
                  <th className="py-2.5 pr-3">{isEn ? "Target" : "Đối tượng áp dụng"}</th>
                  <th className="py-2.5 pr-3">{isEn ? "Shift" : "Ca làm việc"}</th>
                  <th className="py-2.5 pr-3">{isEn ? "Effective Period" : "Thời gian áp dụng"}</th>
                  <th className="py-2.5 pr-3">{isEn ? "Days of Week" : "Ngày trong tuần"}</th>
                  {canAssign && <th className="py-2.5 text-right">{isEn ? "Actions" : "Thao tác"}</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E7F0]">
                {filteredAssignments.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-[#5A6178]">
                      {isEn
                        ? "No shift assignments yet. Default shift (07:00–17:30) applies."
                        : "Chưa có lịch phân ca riêng. Hệ thống đang áp dụng ca hành chính chuẩn."}
                    </td>
                  </tr>
                ) : (
                  filteredAssignments.map((a) => {
                    const emp =
                      a.target_type === "Employee"
                        ? empMap.get(a.target_value.toUpperCase())
                        : undefined;
                    return (
                      <tr key={a.id} className="hover:bg-[#F9FAFD]">
                        <td className="py-3 pr-3">
                          <span className="mr-1.5 rounded bg-[#EEF2FF] px-1.5 py-0.5 text-[10px] font-bold text-[#2F5BFF]">
                            {a.target_type === "Department"
                              ? isEn ? "Dept" : "Phòng ban"
                              : isEn ? "Staff" : "NV"}
                          </span>
                          <span className="font-semibold text-[#111528]">
                            {emp ? `${emp.ten_nv} (${a.target_value})` : a.target_value}
                          </span>
                        </td>
                        <td className="py-3 pr-3">
                          <div className="font-semibold text-[#111528]">
                            {a.shift_name || a.shift_code}
                          </div>
                          <div className="font-mono-tabular text-[11px] text-[#5A6178]">
                            {a.start_time} – {a.end_time}
                          </div>
                        </td>
                        <td className="py-3 pr-3 font-mono-tabular">
                          {a.from_date} → {a.to_date}
                        </td>
                        <td className="py-3 pr-3">
                          <div className="flex flex-wrap gap-1">
                            {a.days_of_week.split(",").filter(Boolean).map((d) => (
                              <span
                                key={d}
                                className="rounded bg-[#F5F7FC] px-1.5 py-0.5 text-[10px] font-semibold text-[#5A6178]"
                              >
                                {d}
                              </span>
                            ))}
                          </div>
                        </td>
                        {canAssign && (
                          <td className="py-3 text-right">
                            <button
                              type="button"
                              onClick={() => deleteShiftAssignment(a.id).then(loadAll)}
                              className="rounded-lg p-1 text-[#FF5C7A] hover:bg-[#FF5C7A]/10"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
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

      {/* Modal: New Shift */}
      {showShiftModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1640]/50 p-4">
          <form
            onSubmit={handleCreateShift}
            className="w-full max-w-md space-y-3 rounded-[18px] bg-white p-5 shadow-xl"
          >
            <h3 className="font-kpi text-base font-bold text-[#111528]">
              {isEn ? "Create Work Shift" : "Thêm mới ca làm việc"}
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Mã ca *</label>
                <input
                  required
                  value={sForm.code}
                  onChange={(e) => setSForm({ ...sForm, code: e.target.value })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                  placeholder="CA_SANG"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Tên ca *</label>
                <input
                  required
                  value={sForm.name}
                  onChange={(e) => setSForm({ ...sForm, name: e.target.value })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                  placeholder="Ca sáng linh hoạt"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Giờ vào *</label>
                <input
                  required
                  type="time"
                  value={sForm.start_time}
                  onChange={(e) => setSForm({ ...sForm, start_time: e.target.value })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Giờ ra *</label>
                <input
                  required
                  type="time"
                  value={sForm.end_time}
                  onChange={(e) => setSForm({ ...sForm, end_time: e.target.value })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">
                Ngày làm việc trong tuần
              </label>
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAYS.map((w) => {
                  const active = sForm.days.includes(w.key);
                  return (
                    <button
                      key={w.key}
                      type="button"
                      onClick={() => setSForm({ ...sForm, days: toggleDay(sForm.days, w.key) })}
                      className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                        active ? "bg-[#2F5BFF] text-white" : "bg-[#F5F7FC] text-[#5A6178]"
                      }`}
                    >
                      {isEn ? w.en : w.vi}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowShiftModal(false)}
                className="rounded-xl border border-[#E4E7F0] px-4 py-2 text-xs font-semibold text-[#5A6178]"
              >
                {isEn ? "Cancel" : "Hủy"}
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#2F5BFF] px-4 py-2 text-xs font-bold text-white"
              >
                {isEn ? "Save Shift" : "Lưu ca"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Assign Shift */}
      {showAssignModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1640]/50 p-4">
          <form
            onSubmit={handleCreateAssignment}
            className="w-full max-w-md space-y-3 rounded-[18px] bg-white p-5 shadow-xl"
          >
            <h3 className="font-kpi text-base font-bold text-[#111528]">
              {isEn ? "Assign Shift Schedule" : "Phân ca làm việc"}
            </h3>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Chọn ca *</label>
              <select
                required
                value={aForm.shift_id}
                onChange={(e) => setAForm({ ...aForm, shift_id: Number(e.target.value) })}
                className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
              >
                {shifts.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.start_time}–{s.end_time})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Áp dụng cho</label>
                <select
                  value={aForm.target_type}
                  onChange={(e) =>
                    setAForm({
                      ...aForm,
                      target_type: e.target.value as "Employee" | "Department",
                      target_value: "",
                    })
                  }
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                >
                  <option value="Employee">Nhân viên</option>
                  <option value="Department">Phòng ban</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">
                  {aForm.target_type === "Employee" ? "Mã NV *" : "Phòng ban *"}
                </label>
                <input
                  required
                  list={aForm.target_type === "Employee" ? "shift-emp-list" : "shift-dept-list"}
                  value={aForm.target_value}
                  onChange={(e) => setAForm({ ...aForm, target_value: e.target.value })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                />
                <datalist id="shift-emp-list">
                  {employees.map((e) => (
                    <option key={e.ma_nv} value={e.ma_nv}>
                      {e.ten_nv ?? ""}
                    </option>
                  ))}
                </datalist>
                <datalist id="shift-dept-list">
                  {departments.map((d) => (
                    <option key={d} value={d} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Từ ngày *</label>
                <input
                  required
                  type="date"
                  value={aForm.from_date}
                  onChange={(e) => setAForm({ ...aForm, from_date: e.target.value })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Đến ngày *</label>
                <input
                  required
                  type="date"
                  value={aForm.to_date}
                  onChange={(e) => setAForm({ ...aForm, to_date: e.target.value })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">
                Ngày lặp lại trong tuần
              </label>
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAYS.map((w) => {
                  const active = aForm.days.includes(w.key);
                  return (
                    <button
                      key={w.key}
                      type="button"
                      onClick={() => setAForm({ ...aForm, days: toggleDay(aForm.days, w.key) })}
                      className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                        active ? "bg-[#2F5BFF] text-white" : "bg-[#F5F7FC] text-[#5A6178]"
                      }`}
                    >
                      {isEn ? w.en : w.vi}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAssignModal(false)}
                className="rounded-xl border border-[#E4E7F0] px-4 py-2 text-xs font-semibold text-[#5A6178]"
              >
                {isEn ? "Cancel" : "Hủy"}
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#2F5BFF] px-4 py-2 text-xs font-bold text-white"
              >
                {isEn ? "Assign" : "Lưu phân ca"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
