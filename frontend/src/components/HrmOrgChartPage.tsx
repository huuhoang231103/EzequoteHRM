import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Building2,
  ChevronDown,
  ChevronRight,
  Mail,
  Network,
  Phone,
  RefreshCw,
  Shield,
  Users,
  X,
} from "lucide-react";
import { fetchHrmEmployees, UnauthorizedError } from "../api/chamcong";
import type { HrmEmployeeRecord } from "../types/attendance";
import type { Lang } from "../i18n";
import { EmployeeAvatar } from "./EmployeeAvatar";

interface Props {
  lang: Lang;
  searchQuery: string;
  onUnauthorized: () => void;
}

interface TeamNode {
  name: string;
  members: HrmEmployeeRecord[];
}

interface DeptNode {
  name: string;
  teams: TeamNode[];
  count: number;
}

interface OfficeNode {
  name: string;
  departments: DeptNode[];
  count: number;
}

export const HrmOrgChartPage: React.FC<Props> = ({
  lang,
  searchQuery,
  onUnauthorized,
}) => {
  const isEn = lang === "en";
  const [employees, setEmployees] = useState<HrmEmployeeRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [selectedEmp, setSelectedEmp] = useState<HrmEmployeeRecord | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchHrmEmployees();
      setEmployees(list.filter((e) => !e.is_deleted));
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to load org chart");
    } finally {
      setLoading(false);
    }
  }, [onUnauthorized]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return employees;
    return employees.filter(
      (e) =>
        e.ma_nv.toLowerCase().includes(q) ||
        (e.ten_nv ?? "").toLowerCase().includes(q) ||
        (e.ten_eng ?? "").toLowerCase().includes(q) ||
        (e.department ?? "").toLowerCase().includes(q) ||
        (e.group_code ?? "").toLowerCase().includes(q) ||
        (e.office ?? "").toLowerCase().includes(q)
    );
  }, [employees, searchQuery]);

  const tree = useMemo<OfficeNode[]>(() => {
    const officeMap = new Map<string, Map<string, Map<string, HrmEmployeeRecord[]>>>();

    for (const emp of filtered) {
      const office = (emp.office || emp.office_form_fill || (isEn ? "Head Office" : "Văn phòng chính")).trim();
      const dept = (emp.department || emp.department_code || (isEn ? "General" : "Chưa phân phòng ban")).trim();
      const team = (emp.group_code || emp.team_form_fill || (isEn ? "Core Team" : "Nhóm chung")).trim();

      if (!officeMap.has(office)) officeMap.set(office, new Map());
      const dMap = officeMap.get(office)!;
      if (!dMap.has(dept)) dMap.set(dept, new Map());
      const tMap = dMap.get(dept)!;
      if (!tMap.has(team)) tMap.set(team, []);
      tMap.get(team)!.push(emp);
    }

    const result: OfficeNode[] = [];
    for (const [officeName, dMap] of officeMap.entries()) {
      const departments: DeptNode[] = [];
      let officeCount = 0;
      for (const [deptName, tMap] of dMap.entries()) {
        const teams: TeamNode[] = [];
        let deptCount = 0;
        for (const [teamName, members] of tMap.entries()) {
          members.sort((a, b) => Number(b.group_leader) - Number(a.group_leader) || a.ma_nv.localeCompare(b.ma_nv));
          teams.push({ name: teamName, members });
          deptCount += members.length;
        }
        teams.sort((a, b) => a.name.localeCompare(b.name));
        departments.push({ name: deptName, teams, count: deptCount });
        officeCount += deptCount;
      }
      departments.sort((a, b) => a.name.localeCompare(b.name));
      result.push({ name: officeName, departments, count: officeCount });
    }
    result.sort((a, b) => b.count - a.count);
    return result;
  }, [filtered, isEn]);

  const toggleKey = (key: string) => {
    setCollapsed((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[18px] border border-[#E4E7F0] bg-white p-4 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EEF2FF] text-[#2F5BFF]">
            <Network className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-bold text-[#111528]">
              {isEn ? "Company Organization Tree" : "Sơ đồ cơ cấu tổ chức"}
            </div>
            <div className="text-xs text-[#5A6178]">
              {isEn
                ? `${tree.length} offices · ${filtered.length} active employees`
                : `${tree.length} văn phòng · ${filtered.length} nhân sự đang làm việc`}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={loadData}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#E4E7F0] px-3 py-1.5 text-xs font-semibold text-[#5A6178] hover:text-[#111528]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          {isEn ? "Refresh" : "Làm mới"}
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-[#FF5C7A]/30 bg-[#FF5C7A]/10 px-4 py-2.5 text-xs font-medium text-[#C42B49]">
          {error}
        </div>
      )}

      {tree.length === 0 && !loading ? (
        <div className="rounded-[18px] border border-[#E4E7F0] bg-white p-8 text-center text-xs text-[#5A6178]">
          {isEn ? "No employees match the current search." : "Không tìm thấy nhân sự phù hợp."}
        </div>
      ) : (
        <div className="space-y-4">
          {tree.map((office) => {
            const oKey = `o:${office.name}`;
            const oCollapsed = Boolean(collapsed[oKey]);
            return (
              <div
                key={office.name}
                className="rounded-[18px] border border-[#E4E7F0] bg-white p-4 shadow-xs"
              >
                <button
                  type="button"
                  onClick={() => toggleKey(oKey)}
                  className="flex w-full items-center justify-between text-left"
                >
                  <div className="flex items-center gap-2.5">
                    {oCollapsed ? (
                      <ChevronRight className="h-4 w-4 text-[#5A6178]" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-[#2F5BFF]" />
                    )}
                    <Building2 className="h-4 w-4 text-[#2F5BFF]" />
                    <span className="font-kpi text-sm font-bold text-[#111528]">
                      {office.name}
                    </span>
                    <span className="rounded-full bg-[#EEF2FF] px-2.5 py-0.5 font-mono-tabular text-[11px] font-bold text-[#2F5BFF]">
                      {office.count} {isEn ? "staff" : "NV"}
                    </span>
                  </div>
                </button>

                {!oCollapsed && (
                  <div className="mt-4 space-y-4 border-l-2 border-[#E4E7F0] pl-4">
                    {office.departments.map((dept) => {
                      const dKey = `d:${office.name}:${dept.name}`;
                      const dCollapsed = Boolean(collapsed[dKey]);
                      return (
                        <div key={dept.name} className="space-y-2.5">
                          <button
                            type="button"
                            onClick={() => toggleKey(dKey)}
                            className="flex items-center gap-2 text-left"
                          >
                            {dCollapsed ? (
                              <ChevronRight className="h-3.5 w-3.5 text-[#5A6178]" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5 text-[#5A6178]" />
                            )}
                            <Users className="h-3.5 w-3.5 text-[#7C3AED]" />
                            <span className="text-xs font-bold text-[#111528]">{dept.name}</span>
                            <span className="rounded-full bg-[#F5F7FC] px-2 py-0.5 font-mono-tabular text-[10px] font-semibold text-[#5A6178]">
                              {dept.count}
                            </span>
                          </button>

                          {!dCollapsed && (
                            <div className="space-y-3 pl-4">
                              {dept.teams.map((team) => (
                                <div
                                  key={team.name}
                                  className="rounded-2xl border border-[#E4E7F0] bg-[#F8FAFC] p-3"
                                >
                                  <div className="mb-2.5 flex items-center justify-between">
                                    <span className="font-mono-tabular text-[11px] font-bold uppercase tracking-wider text-[#5A6178]">
                                      {team.name}
                                    </span>
                                    <span className="font-mono-tabular text-[11px] text-[#5A6178]">
                                      {team.members.length}
                                    </span>
                                  </div>
                                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                                    {team.members.map((emp) => (
                                      <button
                                        key={emp.ma_nv}
                                        type="button"
                                        onClick={() => setSelectedEmp(emp)}
                                        className="flex items-center gap-2.5 rounded-xl border border-[#E4E7F0] bg-white p-2.5 text-left transition hover:border-[#2F5BFF]/50 hover:shadow-xs"
                                      >
                                        <EmployeeAvatar
                                          maNv={emp.ma_nv}
                                          name={emp.ten_nv || emp.ma_nv}
                                          size="sm"
                                          variant={emp.group_leader ? "gold" : "brand"}
                                        />
                                        <div className="min-w-0 flex-1">
                                          <div className="flex items-center gap-1">
                                            <span className="truncate text-xs font-bold text-[#111528]">
                                              {emp.ten_nv || emp.ma_nv}
                                            </span>
                                            {emp.group_leader && (
                                              <Shield className="h-3 w-3 shrink-0 text-[#D97706]" />
                                            )}
                                          </div>
                                          <div className="truncate font-mono-tabular text-[10px] text-[#5A6178]">
                                            {emp.ma_nv}
                                            {emp.position_code ? ` · ${emp.position_code}` : ""}
                                          </div>
                                        </div>
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Quick Profile Modal */}
      {selectedEmp && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1640]/50 p-4"
          onClick={() => setSelectedEmp(null)}
        >
          <div
            className="w-full max-w-md rounded-[18px] bg-white p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <EmployeeAvatar
                  maNv={selectedEmp.ma_nv}
                  name={selectedEmp.ten_nv || selectedEmp.ma_nv}
                  size="md"
                  variant={selectedEmp.group_leader ? "gold" : "brand"}
                />
                <div>
                  <div className="font-kpi text-base font-bold text-[#111528]">
                    {selectedEmp.ten_nv || selectedEmp.ma_nv}
                  </div>
                  <div className="font-mono-tabular text-xs text-[#5A6178]">
                    {selectedEmp.ma_nv}
                    {selectedEmp.ten_eng ? ` · ${selectedEmp.ten_eng}` : ""}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEmp(null)}
                className="rounded-lg p-1 text-[#5A6178] hover:bg-[#F5F7FC]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-2 border-t border-[#E4E7F0] pt-3 text-xs">
              <div className="flex justify-between">
                <span className="text-[#5A6178]">{isEn ? "Department" : "Phòng ban"}</span>
                <span className="font-semibold text-[#111528]">{selectedEmp.department || "—"}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5A6178]">{isEn ? "Team" : "Nhóm"}</span>
                <span className="font-semibold text-[#111528]">{selectedEmp.group_code || "—"}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5A6178]">{isEn ? "Office" : "Văn phòng"}</span>
                <span className="font-semibold text-[#111528]">{selectedEmp.office || "—"}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5A6178]">{isEn ? "Position" : "Chức vụ"}</span>
                <span className="font-semibold text-[#111528]">
                  {selectedEmp.position_code || "—"}
                  {selectedEmp.group_leader ? " (Leader)" : ""}
                </span>
              </div>
              {(selectedEmp.ezequote_email || selectedEmp.email) && (
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1 text-[#5A6178]">
                    <Mail className="h-3.5 w-3.5" /> Email
                  </span>
                  <span className="font-medium text-[#2F5BFF]">
                    {selectedEmp.ezequote_email || selectedEmp.email}
                  </span>
                </div>
              )}
              {selectedEmp.phone && (
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1 text-[#5A6178]">
                    <Phone className="h-3.5 w-3.5" /> {isEn ? "Phone" : "Điện thoại"}
                  </span>
                  <span className="font-mono-tabular font-medium text-[#111528]">
                    {selectedEmp.phone}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

