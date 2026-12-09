import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarCheck,
  Download,
  FileText,
  History,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
} from "lucide-react";
import {
  createAuditLog,
  deleteAttachment,
  downloadAttachmentFile,
  fetchAttachments,
  fetchAuditLogs,
  fetchLeaveBalances,
  uploadAttachment,
  upsertLeaveBalance,
} from "../api/hrmExtras";
import { fetchHrmEmployees, UnauthorizedError } from "../api/chamcong";
import type { HrmAttachmentMeta, HrmAuditLog, HrmLeaveBalance } from "../types/hrmExtras";
import { type HrmEmployeeRecord, isAdminOrHr, isLeaderOrAbove, type UserInfo } from "../types/attendance";
import type { Lang } from "../i18n";

interface Props {
  lang: Lang;
  user: UserInfo;
  searchQuery: string;
  onUnauthorized: () => void;
}

export const HrmDocumentsAuditPage: React.FC<Props> = ({
  lang,
  user,
  searchQuery,
  onUnauthorized,
}) => {
  const isEn = lang === "en";
  const canEdit = isAdminOrHr(user);
  const canViewLogs = isLeaderOrAbove(user);

  const [subTab, setSubTab] = useState<"balances" | "docs" | "audit">("balances");
  const [year, setYear] = useState(new Date().getFullYear());
  const [balances, setBalances] = useState<HrmLeaveBalance[]>([]);
  const [attachments, setAttachments] = useState<HrmAttachmentMeta[]>([]);
  const [logs, setLogs] = useState<HrmAuditLog[]>([]);
  const [employees, setEmployees] = useState<HrmEmployeeRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Modals
  const [showBalModal, setShowBalModal] = useState(false);
  const [balForm, setBalForm] = useState({
    ma_nv: "",
    year: new Date().getFullYear(),
    entitled_days: 12,
    carried_over_days: 0,
    used_days: 0,
    notes: "",
  });

  const [showUploadModal, setShowUploadModal] = useState(false);
  const [upForm, setUpForm] = useState({
    entity_type: "Employee",
    entity_id: "",
    file: null as File | null,
  });

  const [showLogModal, setShowLogModal] = useState(false);
  const [logForm, setLogForm] = useState({
    action: "TRANSFER",
    entity_type: "Employee",
    entity_id: "",
    summary: "",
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
      const [bList, aList, lList, eList] = await Promise.all([
        fetchLeaveBalances(year),
        fetchAttachments(),
        canViewLogs ? fetchAuditLogs(undefined, 100) : Promise.resolve([] as HrmAuditLog[]),
        fetchHrmEmployees().catch(() => [] as HrmEmployeeRecord[]),
      ]);
      setBalances(bList);
      setAttachments(aList);
      setLogs(lList);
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
  }, [year, canViewLogs, onUnauthorized]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const q = searchQuery.trim().toLowerCase();

  const filteredBalances = useMemo(
    () =>
      balances.filter((b) => {
        if (!q) return true;
        const emp = empMap.get(b.ma_nv.toUpperCase());
        return b.ma_nv.toLowerCase().includes(q) || (emp?.ten_nv ?? "").toLowerCase().includes(q);
      }),
    [balances, q, empMap]
  );

  const filteredDocs = useMemo(
    () =>
      attachments.filter((a) => {
        if (!q) return true;
        return (
          a.file_name.toLowerCase().includes(q) ||
          a.entity_id.toLowerCase().includes(q) ||
          a.entity_type.toLowerCase().includes(q)
        );
      }),
    [attachments, q]
  );

  const filteredLogs = useMemo(
    () =>
      logs.filter((l) => {
        if (!q) return true;
        return (
          l.summary.toLowerCase().includes(q) ||
          (l.entity_id ?? "").toLowerCase().includes(q) ||
          (l.actor_name ?? "").toLowerCase().includes(q)
        );
      }),
    [logs, q]
  );

  const handleSaveBalance = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await upsertLeaveBalance({ ...balForm, notes: balForm.notes || null });
      setShowBalModal(false);
      setBalForm({ ma_nv: "", year, entitled_days: 12, carried_over_days: 0, used_days: 0, notes: "" });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    }
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!upForm.file) return;
    try {
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          await uploadAttachment({
            entity_type: upForm.entity_type,
            entity_id: upForm.entity_id,
            file_name: upForm.file!.name,
            mime_type: upForm.file!.type || "application/octet-stream",
            content_base64: String(reader.result || ""),
          });
          setShowUploadModal(false);
          setUpForm({ entity_type: "Employee", entity_id: "", file: null });
          await loadAll();
        } catch (err) {
          setError(err instanceof Error ? err.message : "Upload failed");
        }
      };
      reader.readAsDataURL(upForm.file);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    }
  };

  const handleCreateLog = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await createAuditLog({ ...logForm, entity_id: logForm.entity_id || null });
      setShowLogModal(false);
      setLogForm({ action: "TRANSFER", entity_type: "Employee", entity_id: "", summary: "" });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[18px] border border-[#E4E7F0] bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab("balances")}
            className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
              subTab === "balances"
                ? "bg-[#0B1640] text-white"
                : "bg-[#F5F7FC] text-[#5A6178] hover:text-[#111528]"
            }`}
          >
            <CalendarCheck className="h-4 w-4" />
            {isEn ? `Leave Balance (${balances.length})` : `Quỹ phép năm (${balances.length})`}
          </button>
          <button
            type="button"
            onClick={() => setSubTab("docs")}
            className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
              subTab === "docs"
                ? "bg-[#0B1640] text-white"
                : "bg-[#F5F7FC] text-[#5A6178] hover:text-[#111528]"
            }`}
          >
            <FileText className="h-4 w-4" />
            {isEn ? `Documents & CV (${attachments.length})` : `Tài liệu & CV (${attachments.length})`}
          </button>
          {canViewLogs && (
            <button
              type="button"
              onClick={() => setSubTab("audit")}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                subTab === "audit"
                  ? "bg-[#0B1640] text-white"
                  : "bg-[#F5F7FC] text-[#5A6178] hover:text-[#111528]"
              }`}
            >
              <History className="h-4 w-4" />
              {isEn ? `History & Audit (${logs.length})` : `Biến động & Nhật ký (${logs.length})`}
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          {subTab === "balances" && (
            <select
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              className="rounded-xl border border-[#E4E7F0] bg-[#F8FAFC] px-3 py-1.5 text-xs font-bold"
            >
              <option value={2026}>2026</option>
              <option value={2025}>2025</option>
              <option value={2027}>2027</option>
            </select>
          )}
          <button
            type="button"
            onClick={loadAll}
            disabled={loading}
            className="inline-flex items-center gap-1 rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs font-semibold text-[#5A6178]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
          {canEdit && subTab === "balances" && (
            <button
              type="button"
              onClick={() => {
                setBalForm((f) => ({ ...f, year }));
                setShowBalModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#2F5BFF] px-3.5 py-2 text-xs font-bold text-white"
            >
              <Plus className="h-4 w-4" />
              {isEn ? "Set Balance" : "Cập nhật quỹ phép"}
            </button>
          )}
          {canEdit && subTab === "docs" && (
            <button
              type="button"
              onClick={() => setShowUploadModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#2F5BFF] px-3.5 py-2 text-xs font-bold text-white"
            >
              <Upload className="h-4 w-4" />
              {isEn ? "Upload File" : "Tải tài liệu lên"}
            </button>
          )}
          {canEdit && subTab === "audit" && (
            <button
              type="button"
              onClick={() => setShowLogModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#2F5BFF] px-3.5 py-2 text-xs font-bold text-white"
            >
              <Plus className="h-4 w-4" />
              {isEn ? "Log Event" : "Ghi biến động"}
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-[#FF5C7A]/30 bg-[#FF5C7A]/10 px-4 py-2.5 text-xs text-[#C42B49]">
          {error}
        </div>
      )}

      {/* TAB 1: LEAVE BALANCES */}
      {subTab === "balances" && (
        <div className="rounded-[18px] border border-[#E4E7F0] bg-white p-4 shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E4E7F0] text-[11px] font-semibold text-[#5A6178] uppercase">
                  <th className="py-2.5 pr-3">{isEn ? "Employee" : "Nhân viên"}</th>
                  <th className="py-2.5 pr-3">{isEn ? "Entitled" : "Phép năm"}</th>
                  <th className="py-2.5 pr-3">{isEn ? "Carried Over" : "Tồn năm trước"}</th>
                  <th className="py-2.5 pr-3">{isEn ? "Used (incl. Approved)" : "Đã nghỉ"}</th>
                  <th className="py-2.5 pr-3">{isEn ? "Remaining" : "Còn lại"}</th>
                  <th className="py-2.5">{isEn ? "Notes" : "Ghi chú"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E7F0]">
                {filteredBalances.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-[#5A6178]">
                      {isEn ? "No leave balances configured for this year." : "Chưa thiết lập quỹ phép cho năm này."}
                    </td>
                  </tr>
                ) : (
                  filteredBalances.map((b) => {
                    const emp = empMap.get(b.ma_nv.toUpperCase());
                    return (
                      <tr key={b.id} className="hover:bg-[#F9FAFD]">
                        <td className="py-3 pr-3">
                          <div className="font-semibold text-[#111528]">{emp?.ten_nv ?? b.ma_nv}</div>
                          <div className="font-mono-tabular text-[11px] text-[#5A6178]">{b.ma_nv}</div>
                        </td>
                        <td className="py-3 pr-3 font-mono-tabular font-semibold">{b.entitled_days}</td>
                        <td className="py-3 pr-3 font-mono-tabular">{b.carried_over_days}</td>
                        <td className="py-3 pr-3 font-mono-tabular text-[#D97706] font-semibold">{b.used_days}</td>
                        <td className="py-3 pr-3">
                          <span
                            className={`rounded-full px-2.5 py-0.5 font-mono-tabular text-[11px] font-bold ${
                              b.remaining_days > 0
                                ? "bg-[#E7F9F3] text-[#0E8360]"
                                : "bg-[#FEE2E2] text-[#B91C1C]"
                            }`}
                          >
                            {b.remaining_days} {isEn ? "days" : "ngày"}
                          </span>
                        </td>
                        <td className="py-3 text-[#5A6178]">{b.notes || "—"}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: DOCUMENTS & CV */}
      {subTab === "docs" && (
        <div className="rounded-[18px] border border-[#E4E7F0] bg-white p-4 shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E4E7F0] text-[11px] font-semibold text-[#5A6178] uppercase">
                  <th className="py-2.5 pr-3">{isEn ? "File Name" : "Tên tài liệu"}</th>
                  <th className="py-2.5 pr-3">{isEn ? "Category" : "Phân loại"}</th>
                  <th className="py-2.5 pr-3">{isEn ? "Ref ID" : "Mã đối tượng"}</th>
                  <th className="py-2.5 pr-3">{isEn ? "Size" : "Dung lượng"}</th>
                  <th className="py-2.5 pr-3">{isEn ? "Uploaded" : "Người tải"}</th>
                  <th className="py-2.5 text-right">{isEn ? "Actions" : "Thao tác"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E7F0]">
                {filteredDocs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-[#5A6178]">
                      {isEn ? "No documents uploaded yet." : "Chưa có tài liệu hoặc CV nào được tải lên."}
                    </td>
                  </tr>
                ) : (
                  filteredDocs.map((a) => (
                    <tr key={a.id} className="hover:bg-[#F9FAFD]">
                      <td className="py-3 pr-3 font-semibold text-[#111528]">{a.file_name}</td>
                      <td className="py-3 pr-3">
                        <span className="rounded bg-[#EEF2FF] px-2 py-0.5 text-[10px] font-bold text-[#2F5BFF]">
                          {a.entity_type}
                        </span>
                      </td>
                      <td className="py-3 pr-3 font-mono-tabular">{a.entity_id}</td>
                      <td className="py-3 pr-3 font-mono-tabular text-[#5A6178]">
                        {(a.file_size / 1024).toFixed(1)} KB
                      </td>
                      <td className="py-3 pr-3 text-[#5A6178]">
                        {a.uploaded_by || "—"} · {a.created_at.slice(0, 10)}
                      </td>
                      <td className="py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => downloadAttachmentFile(a.id, a.file_name)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#EEF2FF] px-2 py-1 text-[11px] font-bold text-[#2F5BFF]"
                          >
                            <Download className="h-3 w-3" />
                            {isEn ? "Download" : "Tải về"}
                          </button>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => deleteAttachment(a.id).then(loadAll)}
                              className="rounded-lg p-1 text-[#FF5C7A] hover:bg-[#FF5C7A]/10"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: AUDIT LOGS */}
      {subTab === "audit" && (
        <div className="rounded-[18px] border border-[#E4E7F0] bg-white p-4 shadow-xs">
          <div className="space-y-2.5">
            {filteredLogs.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#5A6178]">
                {isEn ? "No audit history recorded yet." : "Chưa có lịch sử biến động nào."}
              </div>
            ) : (
              filteredLogs.map((l) => (
                <div
                  key={l.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E4E7F0] bg-[#F8FAFC] px-3.5 py-2.5 text-xs"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="rounded-md bg-[#0B1640] px-2 py-0.5 font-mono-tabular text-[10px] font-bold text-white">
                      {l.action}
                    </span>
                    <span className="rounded-md bg-[#EEF2FF] px-2 py-0.5 text-[10px] font-bold text-[#2F5BFF]">
                      {l.entity_type}
                      {l.entity_id ? ` · ${l.entity_id}` : ""}
                    </span>
                    <span className="font-medium text-[#111528]">{l.summary}</span>
                  </div>
                  <div className="font-mono-tabular text-[11px] text-[#5A6178]">
                    {l.actor_name || l.actor_ma_nv || "System"} · {l.created_at}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Modal: Set Leave Balance */}
      {showBalModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1640]/50 p-4">
          <form onSubmit={handleSaveBalance} className="w-full max-w-md space-y-3 rounded-[18px] bg-white p-5 shadow-xl">
            <h3 className="font-kpi text-base font-bold text-[#111528]">
              {isEn ? "Set Annual Leave Balance" : "Cập nhật quỹ phép năm"}
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Mã NV *</label>
                <input
                  required
                  list="bal-emp-list"
                  value={balForm.ma_nv}
                  onChange={(e) => setBalForm({ ...balForm, ma_nv: e.target.value })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                />
                <datalist id="bal-emp-list">
                  {employees.map((e) => (
                    <option key={e.ma_nv} value={e.ma_nv}>{e.ten_nv ?? ""}</option>
                  ))}
                </datalist>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Năm *</label>
                <input
                  type="number"
                  required
                  value={balForm.year}
                  onChange={(e) => setBalForm({ ...balForm, year: Number(e.target.value) })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Phép năm (ngày)</label>
                <input
                  type="number"
                  step={0.5}
                  value={balForm.entitled_days}
                  onChange={(e) => setBalForm({ ...balForm, entitled_days: Number(e.target.value) })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Tồn năm trước</label>
                <input
                  type="number"
                  step={0.5}
                  value={balForm.carried_over_days}
                  onChange={(e) => setBalForm({ ...balForm, carried_over_days: Number(e.target.value) })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowBalModal(false)} className="rounded-xl border border-[#E4E7F0] px-4 py-2 text-xs font-semibold text-[#5A6178]">Hủy</button>
              <button type="submit" className="rounded-xl bg-[#2F5BFF] px-4 py-2 text-xs font-bold text-white">Lưu</button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Upload File */}
      {showUploadModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1640]/50 p-4">
          <form onSubmit={handleUpload} className="w-full max-w-md space-y-3 rounded-[18px] bg-white p-5 shadow-xl">
            <h3 className="font-kpi text-base font-bold text-[#111528]">
              {isEn ? "Upload Document / CV" : "Tải tài liệu / CV đính kèm"}
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Phân loại</label>
                <select
                  value={upForm.entity_type}
                  onChange={(e) => setUpForm({ ...upForm, entity_type: e.target.value })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                >
                  <option value="Employee">Hồ sơ NV (Employee)</option>
                  <option value="Contract">Hợp đồng (Contract)</option>
                  <option value="Candidate">CV Ứng viên (Candidate)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Mã NV / Mã hồ sơ *</label>
                <input
                  required
                  value={upForm.entity_id}
                  onChange={(e) => setUpForm({ ...upForm, entity_id: e.target.value })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                  placeholder="EZE0001 / HD-01"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Chọn file (tối đa 10MB) *</label>
              <input
                required
                type="file"
                onChange={(e) => setUpForm({ ...upForm, file: e.target.files?.[0] ?? null })}
                className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowUploadModal(false)} className="rounded-xl border border-[#E4E7F0] px-4 py-2 text-xs font-semibold text-[#5A6178]">Hủy</button>
              <button type="submit" className="rounded-xl bg-[#2F5BFF] px-4 py-2 text-xs font-bold text-white">Tải lên</button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Create Audit Log */}
      {showLogModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1640]/50 p-4">
          <form onSubmit={handleCreateLog} className="w-full max-w-md space-y-3 rounded-[18px] bg-white p-5 shadow-xl">
            <h3 className="font-kpi text-base font-bold text-[#111528]">
              {isEn ? "Record HR Movement / Event" : "Ghi nhận biến động nhân sự"}
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Loại biến động</label>
                <select
                  value={logForm.action}
                  onChange={(e) => setLogForm({ ...logForm, action: e.target.value })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                >
                  <option value="TRANSFER">Điều chuyển (TRANSFER)</option>
                  <option value="PROMOTE">Thăng chức (PROMOTE)</option>
                  <option value="AWARD">Khen thưởng (AWARD)</option>
                  <option value="DISCIPLINE">Kỷ luật (DISCIPLINE)</option>
                  <option value="UPDATE">Cập nhật (UPDATE)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Mã NV</label>
                <input
                  value={logForm.entity_id}
                  onChange={(e) => setLogForm({ ...logForm, entity_id: e.target.value })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                  placeholder="EZE0001"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Nội dung chi tiết *</label>
              <textarea
                required
                rows={3}
                value={logForm.summary}
                onChange={(e) => setLogForm({ ...logForm, summary: e.target.value })}
                className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                placeholder="VD: Điều chuyển từ Team A sang Team B kể từ 01/01/2027"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowLogModal(false)} className="rounded-xl border border-[#E4E7F0] px-4 py-2 text-xs font-semibold text-[#5A6178]">Hủy</button>
              <button type="submit" className="rounded-xl bg-[#2F5BFF] px-4 py-2 text-xs font-bold text-white">Lưu</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
