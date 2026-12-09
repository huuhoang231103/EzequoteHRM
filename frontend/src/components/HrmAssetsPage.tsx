import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  Laptop,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
} from "lucide-react";
import {
  createAsset,
  createTraining,
  deleteAsset,
  deleteTraining,
  fetchAssets,
  fetchTrainings,
  updateAsset,
  updateTraining,
} from "../api/hrmSuite";
import { fetchHrmEmployees, UnauthorizedError } from "../api/chamcong";
import type { HrmAsset, HrmTraining } from "../types/hrmSuite";
import { type HrmEmployeeRecord, isAdminOrHr, type UserInfo } from "../types/attendance";
import type { Lang } from "../i18n";

interface Props {
  lang: Lang;
  user: UserInfo;
  searchQuery: string;
  onUnauthorized: () => void;
}

export const HrmAssetsPage: React.FC<Props> = ({
  lang,
  user,
  searchQuery,
  onUnauthorized,
}) => {
  const isEn = lang === "en";
  const canEdit = isAdminOrHr(user);

  const [subTab, setSubTab] = useState<"assets" | "trainings">("assets");
  const [assets, setAssets] = useState<HrmAsset[]>([]);
  const [trainings, setTrainings] = useState<HrmTraining[]>([]);
  const [employees, setEmployees] = useState<HrmEmployeeRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [showAssetModal, setShowAssetModal] = useState(false);
  const [aForm, setAForm] = useState({
    asset_code: "",
    name: "",
    category: "Laptop",
    serial_no: "",
    assigned_ma_nv: "",
    assigned_date: "",
    condition_status: "Good",
    notes: "",
  });

  const [showTrainModal, setShowTrainModal] = useState(false);
  const [trForm, setTrForm] = useState({
    title: "",
    category: "Technical",
    trainer: "",
    start_date: "",
    end_date: "",
    status: "Planned",
    participants: "",
    notes: "",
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
      const [aList, tList, eList] = await Promise.all([
        fetchAssets(),
        fetchTrainings(),
        fetchHrmEmployees().catch(() => [] as HrmEmployeeRecord[]),
      ]);
      setAssets(aList);
      setTrainings(tList);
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

  const filteredAssets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return assets;
    return assets.filter((a) => {
      const emp = a.assigned_ma_nv ? empMap.get(a.assigned_ma_nv.toUpperCase()) : undefined;
      return (
        a.asset_code.toLowerCase().includes(q) ||
        a.name.toLowerCase().includes(q) ||
        (a.serial_no ?? "").toLowerCase().includes(q) ||
        (a.assigned_ma_nv ?? "").toLowerCase().includes(q) ||
        (emp?.ten_nv ?? "").toLowerCase().includes(q)
      );
    });
  }, [assets, searchQuery, empMap]);

  const filteredTrainings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return trainings;
    return trainings.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        (t.trainer ?? "").toLowerCase().includes(q) ||
        (t.category ?? "").toLowerCase().includes(q) ||
        (t.participants ?? "").toLowerCase().includes(q)
    );
  }, [trainings, searchQuery]);

  const handleCreateAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await createAsset({
        ...aForm,
        serial_no: aForm.serial_no || null,
        assigned_ma_nv: aForm.assigned_ma_nv || null,
        assigned_date: aForm.assigned_date || null,
        notes: aForm.notes || null,
      });
      setShowAssetModal(false);
      setAForm({
        asset_code: "",
        name: "",
        category: "Laptop",
        serial_no: "",
        assigned_ma_nv: "",
        assigned_date: "",
        condition_status: "Good",
        notes: "",
      });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    }
  };

  const handleCreateTraining = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await createTraining({
        ...trForm,
        category: trForm.category || null,
        trainer: trForm.trainer || null,
        start_date: trForm.start_date || null,
        end_date: trForm.end_date || null,
        participants: trForm.participants || null,
        notes: trForm.notes || null,
      });
      setShowTrainModal(false);
      setTrForm({
        title: "",
        category: "Technical",
        trainer: "",
        start_date: "",
        end_date: "",
        status: "Planned",
        participants: "",
        notes: "",
      });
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
            onClick={() => setSubTab("assets")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
              subTab === "assets"
                ? "bg-[#0B1640] text-white"
                : "bg-[#F5F7FC] text-[#5A6178] hover:text-[#111528]"
            }`}
          >
            <Laptop className="h-4 w-4" />
            {isEn ? `Assets (${assets.length})` : `Tài sản & Thiết bị (${assets.length})`}
          </button>
          <button
            type="button"
            onClick={() => setSubTab("trainings")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
              subTab === "trainings"
                ? "bg-[#0B1640] text-white"
                : "bg-[#F5F7FC] text-[#5A6178] hover:text-[#111528]"
            }`}
          >
            <BookOpen className="h-4 w-4" />
            {isEn ? `Internal Training (${trainings.length})` : `Đào tạo nội bộ (${trainings.length})`}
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
          {canEdit && (
            <button
              type="button"
              onClick={() =>
                subTab === "assets" ? setShowAssetModal(true) : setShowTrainModal(true)
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#2F5BFF] px-4 py-2 text-xs font-bold text-white shadow-xs hover:brightness-105"
            >
              <Plus className="h-4 w-4" />
              {subTab === "assets"
                ? isEn ? "Add Asset" : "Thêm tài sản"
                : isEn ? "New Course" : "Tạo khóa đào tạo"}
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-[#FF5C7A]/30 bg-[#FF5C7A]/10 px-4 py-2.5 text-xs font-medium text-[#C42B49]">
          {error}
        </div>
      )}

      {/* Assets Table */}
      {subTab === "assets" && (
        <div className="rounded-[18px] border border-[#E4E7F0] bg-white p-4 shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E4E7F0] text-[11px] font-semibold text-[#5A6178] uppercase">
                  <th className="py-2.5 pr-3">{isEn ? "Code" : "Mã TS"}</th>
                  <th className="py-2.5 pr-3">{isEn ? "Device / Serial" : "Thiết bị / Serial"}</th>
                  <th className="py-2.5 pr-3">{isEn ? "Category" : "Loại"}</th>
                  <th className="py-2.5 pr-3">{isEn ? "Assigned To" : "Người giữ"}</th>
                  <th className="py-2.5 pr-3">{isEn ? "Condition" : "Tình trạng"}</th>
                  {canEdit && <th className="py-2.5 text-right">{isEn ? "Actions" : "Thao tác"}</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E7F0]">
                {filteredAssets.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-[#5A6178]">
                      {isEn ? "No assets recorded." : "Chưa có dữ liệu tài sản cấp phát."}
                    </td>
                  </tr>
                ) : (
                  filteredAssets.map((a) => {
                    const emp = a.assigned_ma_nv ? empMap.get(a.assigned_ma_nv.toUpperCase()) : undefined;
                    return (
                      <tr key={a.id} className="hover:bg-[#F9FAFD]">
                        <td className="py-3 pr-3 font-mono-tabular font-bold text-[#111528]">
                          {a.asset_code}
                        </td>
                        <td className="py-3 pr-3">
                          <div className="font-semibold text-[#111528]">{a.name}</div>
                          {a.serial_no && (
                            <div className="font-mono-tabular text-[11px] text-[#5A6178]">
                              SN: {a.serial_no}
                            </div>
                          )}
                        </td>
                        <td className="py-3 pr-3">{a.category}</td>
                        <td className="py-3 pr-3">
                          {a.assigned_ma_nv ? (
                            <div>
                              <div className="font-semibold text-[#2F5BFF]">
                                {emp?.ten_nv ?? a.assigned_ma_nv}
                              </div>
                              <div className="font-mono-tabular text-[11px] text-[#5A6178]">
                                {a.assigned_ma_nv}
                                {a.assigned_date ? ` · ${a.assigned_date}` : ""}
                              </div>
                            </div>
                          ) : (
                            <span className="text-[#8B92A8]">{isEn ? "In Stock" : "Trong kho"}</span>
                          )}
                        </td>
                        <td className="py-3 pr-3">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                              a.condition_status === "Good"
                                ? "bg-[#E7F9F3] text-[#0E8360]"
                                : a.condition_status === "Maintenance"
                                ? "bg-[#FFF6D8] text-[#9A6B00]"
                                : "bg-[#F1F5F9] text-[#64748B]"
                            }`}
                          >
                            {a.condition_status}
                          </span>
                        </td>
                        {canEdit && (
                          <td className="py-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              {a.assigned_ma_nv && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateAsset(a.id, {
                                      assigned_ma_nv: "",
                                      assigned_date: "",
                                      condition_status: "Returned",
                                    }).then(loadAll)
                                  }
                                  className="inline-flex items-center gap-1 rounded-lg border border-[#E4E7F0] px-2 py-1 text-[11px] font-semibold text-[#5A6178] hover:text-[#111528]"
                                >
                                  <RotateCcw className="h-3 w-3" />
                                  {isEn ? "Return" : "Thu hồi"}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => deleteAsset(a.id).then(loadAll)}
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

      {/* Trainings Grid */}
      {subTab === "trainings" && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredTrainings.length === 0 ? (
            <div className="col-span-full rounded-[18px] border border-[#E4E7F0] bg-white p-8 text-center text-xs text-[#5A6178]">
              {isEn ? "No training courses yet." : "Chưa có khóa đào tạo nội bộ nào."}
            </div>
          ) : (
            filteredTrainings.map((tr) => (
              <div
                key={tr.id}
                className="flex flex-col justify-between rounded-[18px] border border-[#E4E7F0] bg-white p-4 shadow-xs"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                        tr.status === "Completed"
                          ? "bg-[#E7F9F3] text-[#0E8360]"
                          : tr.status === "Ongoing"
                          ? "bg-[#EEF2FF] text-[#2F5BFF]"
                          : "bg-[#FFF6D8] text-[#9A6B00]"
                      }`}
                    >
                      {tr.status}
                    </span>
                    {canEdit && (
                      <div className="flex items-center gap-1">
                        {tr.status !== "Completed" && (
                          <button
                            type="button"
                            onClick={() =>
                              updateTraining(tr.id, {
                                status: tr.status === "Planned" ? "Ongoing" : "Completed",
                              }).then(loadAll)
                            }
                            className="rounded-lg bg-[#F5F7FC] px-2 py-0.5 text-[10px] font-bold text-[#2F5BFF] hover:bg-[#EEF2FF]"
                          >
                            {tr.status === "Planned"
                              ? isEn ? "Start" : "Bắt đầu"
                              : isEn ? "Complete" : "Hoàn thành"}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => deleteTraining(tr.id).then(loadAll)}
                          className="rounded-lg p-1 text-[#FF5C7A] hover:bg-[#FF5C7A]/10"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  <h4 className="mt-2.5 font-kpi text-sm font-bold text-[#111528]">{tr.title}</h4>
                  <div className="mt-1 space-y-1 text-xs text-[#5A6178]">
                    {tr.trainer && (
                      <div>
                        {isEn ? "Trainer:" : "Giảng viên:"}{" "}
                        <span className="font-semibold text-[#111528]">{tr.trainer}</span>
                      </div>
                    )}
                    {(tr.start_date || tr.end_date) && (
                      <div className="font-mono-tabular text-[11px]">
                        {tr.start_date || "?"} → {tr.end_date || "?"}
                      </div>
                    )}
                    {tr.participants && (
                      <div className="text-[11px]">
                        {isEn ? "Participants:" : "Học viên:"} {tr.participants}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Asset Modal */}
      {showAssetModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1640]/50 p-4">
          <form
            onSubmit={handleCreateAsset}
            className="w-full max-w-md space-y-3 rounded-[18px] bg-white p-5 shadow-xl"
          >
            <h3 className="font-kpi text-base font-bold text-[#111528]">
              {isEn ? "Add Asset / Equipment" : "Thêm tài sản / thiết bị"}
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Mã TS *</label>
                <input
                  required
                  value={aForm.asset_code}
                  onChange={(e) => setAForm({ ...aForm, asset_code: e.target.value })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                  placeholder="LAP-001"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Loại</label>
                <select
                  value={aForm.category}
                  onChange={(e) => setAForm({ ...aForm, category: e.target.value })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                >
                  <option value="Laptop">Laptop</option>
                  <option value="Monitor">Monitor</option>
                  <option value="AccessCard">AccessCard</option>
                  <option value="Phone">Phone</option>
                  <option value="Other">Other</option>
                </select>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Tên thiết bị *</label>
              <input
                required
                value={aForm.name}
                onChange={(e) => setAForm({ ...aForm, name: e.target.value })}
                className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                placeholder="Dell Latitude 5440"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Serial No</label>
                <input
                  value={aForm.serial_no}
                  onChange={(e) => setAForm({ ...aForm, serial_no: e.target.value })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Cấp cho (Mã NV)</label>
                <input
                  list="asset-emp-list"
                  value={aForm.assigned_ma_nv}
                  onChange={(e) => setAForm({ ...aForm, assigned_ma_nv: e.target.value })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                />
                <datalist id="asset-emp-list">
                  {employees.map((emp) => (
                    <option key={emp.ma_nv} value={emp.ma_nv}>
                      {emp.ten_nv ?? ""}
                    </option>
                  ))}
                </datalist>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAssetModal(false)}
                className="rounded-xl border border-[#E4E7F0] px-4 py-2 text-xs font-semibold text-[#5A6178]"
              >
                {isEn ? "Cancel" : "Hủy"}
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#2F5BFF] px-4 py-2 text-xs font-bold text-white"
              >
                {isEn ? "Save Asset" : "Lưu tài sản"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Training Modal */}
      {showTrainModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1640]/50 p-4">
          <form
            onSubmit={handleCreateTraining}
            className="w-full max-w-md space-y-3 rounded-[18px] bg-white p-5 shadow-xl"
          >
            <h3 className="font-kpi text-base font-bold text-[#111528]">
              {isEn ? "Create Training Course" : "Tạo khóa đào tạo nội bộ"}
            </h3>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Tên khóa học *</label>
              <input
                required
                value={trForm.title}
                onChange={(e) => setTrForm({ ...trForm, title: e.target.value })}
                className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                placeholder="VD: Quy trình bóc tách khối lượng chuẩn Úc"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Giảng viên</label>
                <input
                  value={trForm.trainer}
                  onChange={(e) => setTrForm({ ...trForm, trainer: e.target.value })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Trạng thái</label>
                <select
                  value={trForm.status}
                  onChange={(e) => setTrForm({ ...trForm, status: e.target.value })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                >
                  <option value="Planned">Planned</option>
                  <option value="Ongoing">Ongoing</option>
                  <option value="Completed">Completed</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Ngày bắt đầu</label>
                <input
                  type="date"
                  value={trForm.start_date}
                  onChange={(e) => setTrForm({ ...trForm, start_date: e.target.value })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Ngày kết thúc</label>
                <input
                  type="date"
                  value={trForm.end_date}
                  onChange={(e) => setTrForm({ ...trForm, end_date: e.target.value })}
                  className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[#5A6178]">Học viên tham gia</label>
              <input
                value={trForm.participants}
                onChange={(e) => setTrForm({ ...trForm, participants: e.target.value })}
                className="w-full rounded-xl border border-[#E4E7F0] px-3 py-2 text-xs"
                placeholder="VD: Team Estimating, EZ001, EZ002..."
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowTrainModal(false)}
                className="rounded-xl border border-[#E4E7F0] px-4 py-2 text-xs font-semibold text-[#5A6178]"
              >
                {isEn ? "Cancel" : "Hủy"}
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#2F5BFF] px-4 py-2 text-xs font-bold text-white"
              >
                {isEn ? "Save Course" : "Lưu khóa học"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
