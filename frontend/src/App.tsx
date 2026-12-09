import { useCallback, useDeferredValue, useEffect, useMemo, useState } from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import {
  clearStoredAuth,
  fetchChamCong,
  fetchForms,
  fetchHealth,
  getStoredToken,
  getStoredUser,
  triggerSync,
  UnauthorizedError,
} from "./api/chamcong";
import { AccountPage } from "./components/AccountPage";
import { AttendanceTable } from "./components/AttendanceTable";
import { FormsExceptionsCard } from "./components/FormsExceptionsCard";
import { HrmCalendarPage } from "./components/HrmCalendarPage";
import { fetchHrmOverview } from "./api/hrmSuite";
import type { HrmSuiteOverview } from "./types/hrmSuite";
import { HrmAssetsPage } from "./components/HrmAssetsPage";
import { HrmContractsPage } from "./components/HrmContractsPage";
import { HrmDocumentsAuditPage } from "./components/HrmDocumentsAuditPage";
import { HrmShiftsPage } from "./components/HrmShiftsPage";
import { LeaveRequestsSection } from "./components/LeaveRequestsSection";
import { HrmOrgChartPage } from "./components/HrmOrgChartPage";
import { HrmKpiPage } from "./components/HrmKpiPage";
import { HrmRecruitmentPage } from "./components/HrmRecruitmentPage";
import { HrmEmployeesPage } from "./components/HrmEmployeesPage";
import { HrmSuiteInsightsRow } from "./components/HrmSuiteInsightsRow";
import { HrmMonthlyPage } from "./components/HrmMonthlyPage";
import { HrmOvertimePage } from "./components/HrmOvertimePage";
import { HrmTimesheetPage } from "./components/HrmTimesheetPage";
import { ImagePreviewModal } from "./components/ImagePreviewModal";
import { KpiRow } from "./components/KpiRow";
import { LeaveFormsTable } from "./components/LeaveFormsTable";
import { LoginPage } from "./components/LoginPage";
import { PresenceChart } from "./components/PresenceChart";
import { Sidebar } from "./components/Sidebar";
import { Topbar } from "./components/Topbar";
import {
  type ChamCongRow,
  type FormFillRecord,
  type HealthResponse,
  isAdminOrHr,
  isLeaderOrAbove,
  type NavTab,
  type UserInfo,
} from "./types/attendance";
import {
  getStoredLang,
  type Lang,
  setStoredLang,
  translations,
} from "./i18n";

function todayStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function daysAgoStr(days: number): string {
  const dt = new Date();
  dt.setDate(dt.getDate() - days);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function normalizeSearch(val: string): string {
  return val
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/Ä‘/g, "d")
    .replace(/Ä/g, "d")
    .toLowerCase();
}

export function App() {
  const [lang, setLang] = useState<Lang>(() => getStoredLang());
  const t = translations[lang];

  const handleLangChange = useCallback((next: Lang) => {
    setLang(next);
    setStoredLang(next);
  }, []);

  const [user, setUser] = useState<UserInfo | null>(() =>
    getStoredToken() ? getStoredUser() : null
  );
  const [activeTab, setActiveTab] = useState<NavTab>("dashboard");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarHidden, setSidebarHidden] = useState(false);
  const [fromDate, setFromDate] = useState<string>(() => daysAgoStr(1));
  const [toDate, setToDate] = useState<string>(() => todayStr());
  const [searchQuery, setSearchQuery] = useState<string>("");
  const deferredSearch = useDeferredValue(searchQuery);

  const [rows, setRows] = useState<ChamCongRow[]>([]);
  const [forms, setForms] = useState<FormFillRecord[]>([]);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [hrmOverview, setHrmOverview] = useState<HrmSuiteOverview | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [banner, setBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [preview, setPreview] = useState<{ url: string; title: string } | null>(
    null
  );

  const handleLogout = useCallback(() => {
    clearStoredAuth();
    setUser(null);
    setRows([]);
    setBanner(null);
  }, []);

  const loadData = useCallback(
    async (silent = false) => {
      if (!user) return;
      if (!silent) setLoading(true);
      try {
        const [h, data, formData, ov] = await Promise.all([
          fetchHealth().catch(() => null),
          fetchChamCong({ from_date: fromDate, to_date: toDate }),
          fetchForms({ from_date: fromDate, to_date: toDate }),
          fetchHrmOverview().catch(() => null),
        ]);
        if (h) setHealth(h);
        if (ov) setHrmOverview(ov);
        setRows(data);
        setForms(formData);
      } catch (err) {
        if (err instanceof UnauthorizedError) {
          handleLogout();
          return;
        }
        if (!silent) {
          setBanner({
            type: "error",
            text: err instanceof Error ? err.message : t.loadDataError,
          });
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [fromDate, toDate, user, handleLogout, t.loadDataError]
  );

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!user) return;
    const token = getStoredToken();
    if (!token) return;

    let timer: ReturnType<typeof setTimeout> | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let es: EventSource | null = null;
    let disposed = false;

    const onUpdated = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        loadData(true);
      }, 250);
    };

    const connect = () => {
      if (disposed) return;
      es = new EventSource(`/api/events?token=${encodeURIComponent(token)}`);
      es.addEventListener("attendance_updated", onUpdated);
      es.onerror = () => {
        if (es && es.readyState === EventSource.CLOSED) {
          es.removeEventListener("attendance_updated", onUpdated);
          es.close();
          es = null;
          if (!disposed) {
            reconnectTimer = setTimeout(connect, 3000);
          }
        }
      };
    };

    connect();

    return () => {
      disposed = true;
      if (timer) clearTimeout(timer);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (es) {
        es.removeEventListener("attendance_updated", onUpdated);
        es.close();
      }
    };
  }, [user, loadData]);

  const handleSyncNow = async () => {
    setSyncing(true);
    setBanner(null);
    try {
      const effectiveTo = toDate || todayStr();
      const effectiveFrom = fromDate || daysAgoStr(30);
      const res = await triggerSync({
        from_date: effectiveFrom,
        to_date: effectiveTo,
      });
      setBanner({
        type: "success",
        text: `${t.syncDonePrefix} (${res.from_date} â†’ ${res.to_date}): ${res.camera_records} ${t.syncDoneCamera}, ${res.form_records} ${t.syncDoneForms}, ${t.syncDoneUpserted} ${res.upserted_rows} ${t.syncDoneRows}.`,
      });
      await loadData();
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        handleLogout();
        return;
      }
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : t.syncFailed,
      });
    } finally {
      setSyncing(false);
    }
  };

  const searchedRows = useMemo(() => {
    const q = normalizeSearch(deferredSearch.trim());
    if (!q) return rows;
    return rows.filter(
      (r) =>
        normalizeSearch(r.ma_nv).includes(q) ||
        normalizeSearch(r.ten_nv ?? "").includes(q) ||
        normalizeSearch(r.team ?? "").includes(q) ||
        normalizeSearch(r.office ?? "").includes(q)
    );
  }, [rows, deferredSearch]);

  const attendanceRows = useMemo(
    () =>
      searchedRows.filter(
        (r) => r.total_checkin_count > 0 || r.check_in_time !== null
      ),
    [searchedRows]
  );

  const filteredForms = useMemo(() => {
    const q = normalizeSearch(deferredSearch.trim());
    if (!q) return forms;
    return forms.filter(
      (f) =>
        normalizeSearch(f.ma_nv).includes(q) ||
        normalizeSearch(f.ten_nv ?? "").includes(q) ||
        normalizeSearch(f.ten_eng ?? "").includes(q) ||
        normalizeSearch(f.team ?? "").includes(q) ||
        normalizeSearch(f.office ?? "").includes(q) ||
        normalizeSearch(f.approver ?? "").includes(q)
    );
  }, [forms, deferredSearch]);

  if (!user) {
    return (
      <LoginPage
        lang={lang}
        onLangChange={handleLangChange}
        onSuccess={(data) => {
          setUser(data.user);
        }}
      />
    );
  }

  const canSync = isAdminOrHr(user);
  const scopeLabel = isAdminOrHr(user)
    ? lang === "en"
      ? "Scope: All Company"
      : "Pháº¡m vi: ToÃ n cÃ´ng ty"
    : isLeaderOrAbove(user)
    ? `${lang === "en" ? "Scope: Team" : "Pháº¡m vi: NhÃ³m"} ${user.group_code || user.department_code || ""}`.trim()
    : lang === "en"
    ? "Scope: Personal"
    : "Pháº¡m vi: CÃ¡ nhÃ¢n";

  return (
    <div className="flex h-screen overflow-hidden bg-[#F5F7FC] text-[#111528]">
      <Sidebar
        lang={lang}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        health={health}
        syncing={syncing}
        onSyncNow={handleSyncNow}
        user={user}
        onLogout={handleLogout}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        desktopHidden={sidebarHidden}
      />

      <div
        className={`flex min-w-0 flex-1 flex-col overflow-hidden transition-[padding] duration-200 ${
          sidebarHidden ? "lg:pl-0" : "lg:pl-[236px]"
        }`}
      >
        <Topbar
          lang={lang}
          onLangChange={handleLangChange}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          health={health}
          loading={loading}
          onRefresh={loadData}
          onOpenMenu={() => setMobileMenuOpen(true)}
          sidebarHidden={sidebarHidden}
          onToggleSidebar={() => setSidebarHidden((v) => !v)}
        />

        <main className="flex-1 overflow-y-auto">
          <div className="mx-auto max-w-[1440px] space-y-4 p-4 sm:space-y-5 sm:p-6">
          {/* Greeting / Header Row */}
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="font-mono-tabular text-[11px] font-semibold tracking-[0.14em] text-[#5A6178] uppercase">
                {new Intl.DateTimeFormat(lang === "en" ? "en-US" : "vi-VN", {
                  weekday: "long",
                  day: "2-digit",
                  month: "long",
                  year: "numeric",
                })
                  .format(new Date())
                  .toUpperCase()}
              </div>
              <h1 className="font-kpi mt-1 text-2xl font-bold tracking-tight text-[#111528] sm:text-3xl">
                {activeTab === "dashboard" && `${t.greetingPrefix}, ${user.full_name}`}
                {activeTab === "attendance" && t.titleAttendance}
                {activeTab === "leave" && t.titleLeave}
                {activeTab === "hrm-employees" && t.titleHrmEmployees}
                {activeTab === "hrm-orgchart" && t.titleHrmOrgChart}
                {activeTab === "hrm-contracts" && t.titleHrmContracts}
                {activeTab === "hrm-recruitment" && t.titleHrmRecruitment}
                {activeTab === "hrm-kpi" && t.titleHrmKpi}
                {activeTab === "hrm-assets" && t.titleHrmAssets}
                {activeTab === "hrm-docs" && t.titleHrmDocs}
                {activeTab === "hrm-shifts" && t.titleHrmShifts}
                {activeTab === "hrm-timesheet" && t.titleHrmTimesheet}
                {activeTab === "hrm-monthly" && t.titleHrmMonthly}
                {activeTab === "hrm-overtime" && t.titleHrmOvertime}
                {activeTab === "hrm-calendar" && t.titleHrmCalendar}
                {activeTab === "account" && t.titleAccount}
              </h1>
              {activeTab === "dashboard" && (
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EEF2FF] px-3 py-1 text-xs font-semibold text-[#2F5BFF]">
                    {scopeLabel}
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E4E7F0] bg-white px-3 py-1 text-xs font-medium text-[#5A6178]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#22C997]" />
                    {searchedRows.filter((r) => r.attendance_status === "PRESENT").length} {t.pillOnTime}
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E4E7F0] bg-white px-3 py-1 text-xs font-medium text-[#5A6178]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#FFC93C]" />
                    {searchedRows.filter((r) => r.attendance_status === "ON_LEAVE").length} {t.pillOnLeave}
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E4E7F0] bg-white px-3 py-1 text-xs font-medium text-[#5A6178]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#FF5C7A]" />
                    {searchedRows.filter((r) => r.attendance_status === "MISSING_CHECKOUT").length} {t.pillMissingOut}
                  </span>
                </div>
              )}
            </div>

            {/* Mobile Nav Switcher */}
            <div className="flex flex-wrap gap-1.5 lg:hidden">
              {(
                [
                  ["dashboard", t.navDashboard],
                  ["attendance", t.navAttendance],
                  ["leave", t.navLeave],
                  ["hrm-employees", t.navHrmEmployees],
                  ["hrm-timesheet", t.navHrmTimesheet],
                  ["hrm-monthly", t.navHrmMonthly],
                  ["hrm-overtime", t.navHrmOvertime],
                  ["hrm-calendar", t.navHrmCalendar],
                  ["account", t.navAccount],
                ] as [NavTab, string][]
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
                    activeTab === id
                      ? "bg-[#0B1640] text-white"
                      : "bg-white text-[#5A6178]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Feedback Banner */}
          {banner && (
            <div
              className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm ${
                banner.type === "success"
                  ? "border-[#22C997]/30 bg-[#22C997]/10 text-[#128562]"
                  : "border-[#FF5C7A]/30 bg-[#FF5C7A]/10 text-[#C42B49]"
              }`}
            >
              <div className="flex items-center gap-2 font-medium">
                {banner.type === "success" ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                ) : (
                  <XCircle className="h-4 w-4 shrink-0" />
                )}
                <span>{banner.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setBanner(null)}
                className="text-xs font-semibold underline"
              >
                {t.close}
              </button>
            </div>
          )}

          {/* Dashboard View */}
          {activeTab === "dashboard" && (
            <>
              <KpiRow rows={searchedRows} lang={lang} />
              <HrmSuiteInsightsRow overview={hrmOverview} lang={lang} onNavigate={setActiveTab} />
              <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
                <div className="xl:col-span-2">
                  <PresenceChart rows={searchedRows} lang={lang} />
                </div>
                <div>
                  <FormsExceptionsCard rows={searchedRows} lang={lang} />
                </div>
              </div>
              <AttendanceTable
                lang={lang}
                rows={searchedRows}
                fromDate={fromDate}
                toDate={toDate}
                onFromDateChange={setFromDate}
                onToDateChange={setToDate}
                canSync={canSync}
                syncing={syncing}
                onSyncNow={handleSyncNow}
                onPreviewImage={(url, title) => setPreview({ url, title })}
              />
            </>
          )}

          {/* Attendance View */}
          {activeTab === "attendance" && (
            <AttendanceTable
              lang={lang}
              rows={attendanceRows}
              fromDate={fromDate}
              toDate={toDate}
              onFromDateChange={setFromDate}
              onToDateChange={setToDate}
              canSync={canSync}
              syncing={syncing}
              onSyncNow={handleSyncNow}
              onPreviewImage={(url, title) => setPreview({ url, title })}
            />
          )}

          {/* Leave & Forms View (Realtime from tblFormFill) */}
          {activeTab === "leave" && (
            <>
              <LeaveRequestsSection
                lang={lang}
                user={user}
                approvedForms={filteredForms}
                onUnauthorized={handleLogout}
              />
            <LeaveFormsTable
              lang={lang}
              rows={filteredForms}
              fromDate={fromDate}
              toDate={toDate}
              onFromDateChange={setFromDate}
              onToDateChange={setToDate}
            />
            </>
          )}

          {/* HRM Sub-tabs (Read-Only) */}
          {activeTab === "hrm-recruitment" && (
            <HrmRecruitmentPage
              lang={lang}
              user={user}
              searchQuery={deferredSearch}
              onUnauthorized={handleLogout}
            />
          )}

          {activeTab === "hrm-kpi" && (
            <HrmKpiPage
              lang={lang}
              user={user}
              searchQuery={deferredSearch}
              onUnauthorized={handleLogout}
            />
          )}

          {activeTab === "hrm-orgchart" && (
            <HrmOrgChartPage
              lang={lang}
              searchQuery={deferredSearch}
              onUnauthorized={handleLogout}
            />
          )}

          {activeTab === "hrm-docs" && (
            <HrmDocumentsAuditPage
              lang={lang}
              user={user}
              searchQuery={deferredSearch}
              onUnauthorized={handleLogout}
            />
          )}

          {activeTab === "hrm-assets" && (
            <HrmAssetsPage
              lang={lang}
              user={user}
              searchQuery={deferredSearch}
              onUnauthorized={handleLogout}
            />
          )}

          {activeTab === "hrm-contracts" && (
            <HrmContractsPage
              lang={lang}
              user={user}
              searchQuery={deferredSearch}
              onUnauthorized={handleLogout}
            />
          )}

          {activeTab === "hrm-employees" && (
            <HrmEmployeesPage
              lang={lang}
              searchQuery={deferredSearch}
              onUnauthorized={handleLogout}
            />
          )}

          {activeTab === "hrm-shifts" && (
            <HrmShiftsPage
              lang={lang}
              user={user}
              searchQuery={deferredSearch}
              onUnauthorized={handleLogout}
            />
          )}

          {activeTab === "hrm-timesheet" && (
            <HrmTimesheetPage
              lang={lang}
              searchQuery={deferredSearch}
              onUnauthorized={handleLogout}
            />
          )}

          {activeTab === "hrm-monthly" && (
            <HrmMonthlyPage
              lang={lang}
              searchQuery={deferredSearch}
              onUnauthorized={handleLogout}
            />
          )}

          {activeTab === "hrm-overtime" && (
            <HrmOvertimePage
              lang={lang}
              searchQuery={deferredSearch}
              onUnauthorized={handleLogout}
            />
          )}

          {activeTab === "hrm-calendar" && (
            <HrmCalendarPage
              lang={lang}
              user={user}
              onUnauthorized={handleLogout}
            />
          )}

          {/* Account & Profile View */}
          {activeTab === "account" && (
            <AccountPage
              lang={lang}
              user={user}
              searchQuery={deferredSearch}
              onUnauthorized={handleLogout}
            />
          )}
          </div>
        </main>
      </div>

      <ImagePreviewModal
        url={preview?.url ?? null}
        title={preview?.title ?? ""}
        onClose={() => setPreview(null)}
      />
    </div>
  );
}

export default App;






