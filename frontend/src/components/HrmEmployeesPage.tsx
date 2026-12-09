import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Briefcase,
  ChevronLeft,
  ChevronRight,
  Eye,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  User,
  X,
} from "lucide-react";
import {
  fetchHrmEmployeeDetail,
  fetchHrmEmployees,
  UnauthorizedError,
} from "../api/chamcong";
import type { Lang } from "../i18n";
import { EmployeeAvatar } from "./EmployeeAvatar";
import type {
  HrmEmployeeDetailResponse,
  HrmEmployeeRecord,
} from "../types/attendance";

interface HrmEmployeesPageProps {
  lang: Lang;
  searchQuery: string;
  onUnauthorized: () => void;
}

type StatusFilter = "ACTIVE" | "ALL" | "RESIGNED";

function normalizeSearch(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase();
}

export const HrmEmployeesPage: React.FC<HrmEmployeesPageProps> = ({
  lang,
  searchQuery,
  onUnauthorized,
}) => {
  const isVi = lang === "vi";
  const [employees, setEmployees] = useState<HrmEmployeeRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ACTIVE");
  const [teamFilter, setTeamFilter] = useState<string>("ALL");
  const [page, setPage] = useState(1);
  const pageSize = 50;

  const [detail, setDetail] = useState<HrmEmployeeDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchHrmEmployees();
      setEmployees(data);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to load employees");
    } finally {
      setLoading(false);
    }
  }, [onUnauthorized]);

  useEffect(() => {
    load();
  }, [load]);

  const openDetail = async (maNv: string) => {
    setDetailLoading(true);
    try {
      const res = await fetchHrmEmployeeDetail(maNv);
      setDetail(res);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to load detail");
    } finally {
      setDetailLoading(false);
    }
  };

  const teamOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const e of employees) {
      if (statusFilter === "ACTIVE" && e.is_deleted) continue;
      if (statusFilter === "RESIGNED" && !e.is_deleted) continue;
      const key = (e.department || e.department_code || e.group_code || "").trim();
      if (!key) continue;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [employees, statusFilter]);

  const filtered = useMemo(() => {
    const q = normalizeSearch(searchQuery.trim());
    return employees.filter((e) => {
      if (statusFilter === "ACTIVE" && e.is_deleted) return false;
      if (statusFilter === "RESIGNED" && !e.is_deleted) return false;
      if (teamFilter !== "ALL") {
        const empTeam = (e.department || e.department_code || e.group_code || "").trim();
        if (empTeam !== teamFilter) return false;
      }
      if (!q) return true;
      return (
        normalizeSearch(e.ma_nv).includes(q) ||
        normalizeSearch(e.ten_nv ?? "").includes(q) ||
        normalizeSearch(e.ten_eng ?? "").includes(q) ||
        normalizeSearch(e.email ?? "").includes(q) ||
        normalizeSearch(e.ezequote_email ?? "").includes(q) ||
        normalizeSearch(e.department ?? "").includes(q) ||
        normalizeSearch(e.group_code ?? "").includes(q) ||
        normalizeSearch(e.office ?? "").includes(q)
      );
    });
  }, [employees, statusFilter, teamFilter, searchQuery]);

  useEffect(() => {
    setPage(1);
  }, [searchQuery, statusFilter, teamFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, safePage]);

  const activeCount = useMemo(
    () => employees.filter((e) => !e.is_deleted).length,
    [employees]
  );

  return (
    <div className="space-y-4">
      <div className="rounded-[18px] border border-[#E4E7F0] bg-white p-5 shadow-[0_6px_24px_rgba(11,22,64,0.05)]">
        {/* Header & Filter */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#22C997]/30 bg-[#22C997]/10 px-3 py-1 text-xs font-semibold text-[#128562]">
              <Lock className="h-3.5 w-3.5" />
              {isVi ? "Chỉ đọc" : "Read-only"}
            </span>
            {(
              [
                {
                  id: "ACTIVE",
                  label: isVi ? `Đang làm (${activeCount})` : `Active (${activeCount})`,
                },
                {
                  id: "RESIGNED",
                  label: isVi
                    ? `Đã nghỉ (${employees.length - activeCount})`
                    : `Resigned (${employees.length - activeCount})`,
                },
                {
                  id: "ALL",
                  label: isVi ? `Tất cả (${employees.length})` : `All (${employees.length})`,
                },
              ] as { id: StatusFilter; label: string }[]
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  statusFilter === f.id
                    ? "bg-[#0B1640] text-white"
                    : "bg-[#F5F7FC] text-[#5A6178] hover:bg-[#E4E7F0]/70"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3">
            <select
              value={teamFilter}
              onChange={(e) => setTeamFilter(e.target.value)}
              className="rounded-xl border border-[#E4E7F0] bg-[#F5F7FC] px-3 py-1.5 text-xs font-semibold text-[#111528] outline-none transition focus:border-[#2F5BFF]"
            >
              <option value="ALL">
                {isVi ? "Tất cả phòng ban / team" : "All teams"}
              </option>
              {teamOptions.map(([teamName, count]) => (
                <option key={teamName} value={teamName}>
                  {teamName} ({count})
                </option>
              ))}
            </select>

            <span className="font-mono-tabular text-xs text-[#5A6178]">
              {filtered.length} {isVi ? "nhân sự" : "employees"}
            </span>
          </div>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-[#FF5C7A]/30 bg-[#FF5C7A]/10 px-4 py-2.5 text-xs font-medium text-[#C42B49]">
            {error}
          </div>
        )}

        {loading ? (
          <div className="py-14 text-center text-sm text-[#5A6178]">
            {isVi ? "Đang tải hồ sơ nhân sự..." : "Loading employees..."}
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-14 text-center text-sm text-[#5A6178]">
            {isVi ? "Không tìm thấy nhân sự phù hợp." : "No matching employees found."}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead>
                <tr className="border-b border-[#E4E7F0] text-[11px] font-semibold tracking-wider text-[#5A6178] uppercase">
                  <th className="py-2.5 pr-3">{isVi ? "Nhân viên" : "Employee"}</th>
                  <th className="py-2.5 px-3">{isVi ? "Phòng ban / Nhóm" : "Dept / Group"}</th>
                  <th className="py-2.5 px-3">{isVi ? "Văn phòng" : "Office"}</th>
                  <th className="py-2.5 px-3">{isVi ? "Liên hệ" : "Contact"}</th>
                  <th className="py-2.5 px-3">{isVi ? "Ngày vào" : "Start Date"}</th>
                  <th className="py-2.5 pl-3 text-right">{isVi ? "Chi tiết" : "Detail"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F2F8]">
                {paged.map((emp) => (
                  <tr
                    key={emp.ma_nv}
                    onClick={() => openDetail(emp.ma_nv)}
                    className="cursor-pointer transition hover:bg-[#F8FAFF]"
                  >
                    <td className="py-3 pr-3">
                      <div className="flex items-center gap-2.5">
                        <EmployeeAvatar
                          maNv={emp.ma_nv}
                          name={emp.ten_nv || emp.ma_nv}
                          size="sm"
                          variant="soft"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 font-semibold text-[#111528]">
                            <span className="truncate">{emp.ten_nv || emp.ma_nv}</span>
                            {emp.ten_eng && (
                              <span className="text-xs font-normal text-[#5A6178]">
                                ({emp.ten_eng})
                              </span>
                            )}
                            {emp.group_leader && (
                              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#2F5BFF]" />
                            )}
                          </div>
                          <div className="font-mono-tabular text-xs text-[#2F5BFF]">
                            {emp.ma_nv}
                            {emp.position_code ? ` · ${emp.position_code}` : ""}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-xs text-[#111528]">
                      <div>{emp.department || emp.department_code || "—"}</div>
                      {emp.group_code && (
                        <div className="text-[#5A6178]">{emp.group_code}</div>
                      )}
                    </td>
                    <td className="py-3 px-3 text-xs text-[#5A6178]">
                      {emp.office || emp.office_form_fill || "—"}
                    </td>
                    <td className="py-3 px-3 text-xs">
                      <div className="truncate text-[#111528]">
                        {emp.ezequote_email || emp.email || "—"}
                      </div>
                      {emp.phone && (
                        <div className="font-mono-tabular text-[#5A6178]">
                          {emp.phone}
                        </div>
                      )}
                    </td>
                    <td className="font-mono-tabular py-3 px-3 text-xs text-[#5A6178]">
                      {emp.start_date || "—"}
                    </td>
                    <td className="py-3 pl-3 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openDetail(emp.ma_nv);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#E4E7F0] bg-white px-2.5 py-1 text-xs font-semibold text-[#2F5BFF] hover:border-[#2F5BFF]"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        {isVi ? "Xem" : "View"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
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

      {/* Employee Detail Modal */}
      {(detail || detailLoading) && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1640]/50 p-4 backdrop-blur-xs"
          onClick={() => !detailLoading && setDetail(null)}
        >
          <div
            className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#E4E7F0] bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {detailLoading && !detail ? (
              <div className="py-12 text-center text-sm text-[#5A6178]">
                {isVi ? "Đang tải chi tiết..." : "Loading detail..."}
              </div>
            ) : detail ? (
              <div className="space-y-5">
                <div className="flex items-start justify-between gap-3 border-b border-[#E4E7F0] pb-4">
                  <div className="flex items-center gap-3">
                    <EmployeeAvatar
                      maNv={detail.employee.ma_nv}
                      name={detail.employee.ten_nv || detail.employee.ma_nv}
                      size="lg"
                      variant="brand"
                    />
                    <div>
                      <h3 className="text-lg font-bold text-[#111528]">
                        {detail.employee.ten_nv || detail.employee.ma_nv}
                        {detail.employee.ten_eng
                          ? ` (${detail.employee.ten_eng})`
                          : ""}
                      </h3>
                      <div className="font-mono-tabular text-xs text-[#2F5BFF]">
                        {detail.employee.ma_nv} ·{" "}
                        {detail.employee.department ||
                          detail.employee.department_code ||
                          "—"}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDetail(null)}
                    className="rounded-lg p-1.5 text-[#5A6178] hover:bg-[#F5F7FC]"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-2 rounded-xl bg-[#F8FAFF] p-3.5 text-xs">
                    <div className="flex items-center gap-1.5 font-bold text-[#0B1640] uppercase">
                      <User className="h-3.5 w-3.5 text-[#2F5BFF]" />
                      {isVi ? "Thông tin cá nhân" : "Personal"}
                    </div>
                    <div>
                      <span className="text-[#5A6178]">{isVi ? "Ngày sinh: " : "DOB: "}</span>
                      <span className="font-medium text-[#111528]">
                        {detail.employee.birth_date || "—"}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#5A6178]">{isVi ? "Giới tính: " : "Gender: "}</span>
                      <span className="font-medium text-[#111528]">
                        {detail.employee.gender === null
                          ? "—"
                          : detail.employee.gender
                          ? isVi ? "Nam" : "Male"
                          : isVi ? "Nữ" : "Female"}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#5A6178]">{isVi ? "Quê quán: " : "Hometown: "}</span>
                      <span className="font-medium text-[#111528]">
                        {detail.employee.hometown || "—"}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#5A6178]">CCCD/CMND: </span>
                      <span className="font-mono-tabular font-medium text-[#111528]">
                        {detail.employee.id_card || "—"}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2 rounded-xl bg-[#F8FAFF] p-3.5 text-xs">
                    <div className="flex items-center gap-1.5 font-bold text-[#0B1640] uppercase">
                      <Briefcase className="h-3.5 w-3.5 text-[#2F5BFF]" />
                      {isVi ? "Công việc & Hợp đồng" : "Work & Contract"}
                    </div>
                    <div>
                      <span className="text-[#5A6178]">{isVi ? "Chức vụ / Nhóm: " : "Position / Group: "}</span>
                      <span className="font-medium text-[#111528]">
                        {detail.employee.position_code || "—"} / {detail.employee.group_code || "—"}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#5A6178]">{isVi ? "Văn phòng: " : "Office: "}</span>
                      <span className="font-medium text-[#111528]">
                        {detail.employee.office || detail.employee.office_form_fill || "—"}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#5A6178]">{isVi ? "Ngày vào làm: " : "Start date: "}</span>
                      <span className="font-mono-tabular font-medium text-[#111528]">
                        {detail.employee.start_date || "—"}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#5A6178]">{isVi ? "Hợp đồng: " : "Contract: "}</span>
                      <span className="font-medium text-[#111528]">
                        {detail.employee.contract_date || (detail.employee.is_signed_contract ? (isVi ? "Đã ký" : "Signed") : "—")}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2 rounded-xl bg-[#F8FAFF] p-3.5 text-xs sm:col-span-2">
                    <div className="flex items-center gap-3 font-bold text-[#0B1640] uppercase">
                      <span className="inline-flex items-center gap-1.5">
                        <Mail className="h-3.5 w-3.5 text-[#2F5BFF]" />
                        {isVi ? "Liên hệ & Tài chính" : "Contact & Payroll Info"}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div>
                        <span className="text-[#5A6178]">Email: </span>
                        <span className="font-medium text-[#111528]">
                          {detail.employee.ezequote_email || detail.employee.email || "—"}
                        </span>
                      </div>
                      <div className="flex items-center gap-1">
                        <Phone className="h-3 w-3 text-[#5A6178]" />
                        <span className="font-mono-tabular font-medium text-[#111528]">
                          {detail.employee.phone || "—"}
                        </span>
                      </div>
                      <div>
                        <span className="text-[#5A6178]">{isVi ? "Số TK: " : "Bank Account: "}</span>
                        <span className="font-mono-tabular font-medium text-[#111528]">
                          {detail.employee.bank_account || "—"}
                        </span>
                      </div>
                      <div>
                        <span className="text-[#5A6178]">{isVi ? "MST / BHXH: " : "Tax / Social Ins: "}</span>
                        <span className="font-mono-tabular font-medium text-[#111528]">
                          {detail.employee.tax_code || "—"} / {detail.employee.social_insurance_code || "—"}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {detail.periods.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-bold text-[#0B1640] uppercase">
                      {isVi ? "Giai đoạn (Thử việc / Thai sản / Nghỉ việc)" : "Periods"}
                    </div>
                    <div className="space-y-2">
                      {detail.periods.map((p, idx) => (
                        <div
                          key={`${p.kind}-${idx}`}
                          className="rounded-xl border border-[#E4E7F0] px-3.5 py-2.5 text-xs"
                        >
                          <div className="flex items-center justify-between font-semibold text-[#111528]">
                            <span className="uppercase text-[#2F5BFF]">{p.kind}</span>
                            <span className="font-mono-tabular text-[#5A6178]">
                              {p.from_date || "?"} → {p.to_date || "?"}
                            </span>
                          </div>
                          {p.note && <p className="mt-1 text-[#5A6178]">{p.note}</p>}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
};
