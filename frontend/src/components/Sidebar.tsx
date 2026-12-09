import React, { useEffect, useState } from "react";
import {
  Briefcase,
  Calculator,
  CalendarCheck2,
  CalendarClock,
  CalendarDays,
  Camera,
  ChevronDown,
  Clock3,
  IdCard,
  LayoutDashboard,
  LogOut,
  RefreshCw,
  Sparkles,
  UserCog,
  X,
} from "lucide-react";
import {
  type HealthResponse,
  isAdminOrHr,
  type NavTab,
  type UserInfo,
} from "../types/attendance";
import { type Lang, translations } from "../i18n";
import { EmployeeAvatar } from "./EmployeeAvatar";

interface SidebarProps {
  lang: Lang;
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  health: HealthResponse | null;
  syncing: boolean;
  onSyncNow: () => void;
  user: UserInfo;
  onLogout: () => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
  desktopHidden?: boolean;
}

export const Sidebar: React.FC<SidebarProps> = ({
  lang,
  activeTab,
  onSelectTab,
  health,
  syncing,
  onSyncNow,
  user,
  onLogout,
  mobileOpen = false,
  onCloseMobile,
  desktopHidden = false,
}) => {
  const t = translations[lang];
  const canSync = isAdminOrHr(user);
  const isHrmActive = activeTab.startsWith("hrm-");
  const [hrmOpen, setHrmOpen] = useState(true);

  useEffect(() => {
    if (isHrmActive) setHrmOpen(true);
  }, [isHrmActive]);

  const mainItems: { id: NavTab; label: string; icon: React.ReactNode }[] = [
    {
      id: "dashboard",
      label: t.navDashboard,
      icon: <LayoutDashboard className="h-[18px] w-[18px]" strokeWidth={1.75} />,
    },
    {
      id: "attendance",
      label: t.navAttendance,
      icon: <Camera className="h-[18px] w-[18px]" strokeWidth={1.75} />,
    },
    {
      id: "leave",
      label: t.navLeave,
      icon: <CalendarCheck2 className="h-[18px] w-[18px]" strokeWidth={1.75} />,
    },
  ];

  const hrmSubItems: { id: NavTab; label: string; icon: React.ReactNode }[] = [
    {
      id: "hrm-employees",
      label: t.navHrmEmployees,
      icon: <IdCard className="h-[16px] w-[16px]" strokeWidth={1.75} />,
    },
    {
      id: "hrm-timesheet",
      label: t.navHrmTimesheet,
      icon: <Calculator className="h-[16px] w-[16px]" strokeWidth={1.75} />,
    },
    {
      id: "hrm-monthly",
      label: t.navHrmMonthly,
      icon: <CalendarClock className="h-[16px] w-[16px]" strokeWidth={1.75} />,
    },
    {
      id: "hrm-overtime",
      label: t.navHrmOvertime,
      icon: <Clock3 className="h-[16px] w-[16px]" strokeWidth={1.75} />,
    },
    {
      id: "hrm-calendar",
      label: t.navHrmCalendar,
      icon: <CalendarDays className="h-[16px] w-[16px]" strokeWidth={1.75} />,
    },
  ];

  const isHealthy = health?.status === "ok";

  const handleSelect = (tab: NavTab) => {
    onSelectTab(tab);
    onCloseMobile?.();
  };

  const sidebarContent = (
    <aside className="flex h-full w-[256px] flex-col justify-between bg-[#0B1640] px-4 py-5 text-white lg:w-[236px]">
      <div>
        {/* Brand Lockup */}
        <div className="mb-5 flex items-center justify-between px-2">
          <div className="flex items-center gap-3">
            <img
              src="/ezequote-logo.png"
              alt="Ezequote"
              className="h-9 w-9 rounded-full bg-white object-contain p-0.5 shadow-sm"
            />
            <div>
              <div className="font-kpi text-lg font-bold tracking-wide text-white leading-none">
                EZEQUOTE
              </div>
              <div className="font-mono-tabular mt-1 text-[10px] font-medium tracking-[0.14em] text-[#8FA6FF] uppercase">
                {t.brandSub}
              </div>
            </div>
          </div>
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              className="rounded-lg p-1.5 text-[#8FA6FF] hover:bg-white/10 hover:text-white lg:hidden"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        {/* Org Switcher Card */}
        <div className="mb-6 flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.06] px-3 py-2.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#FFC93C] text-xs font-bold text-[#0B1640]">
              EQ
            </div>
            <div>
              <div className="text-xs font-semibold text-white">Ezequote HRM</div>
              <div className="text-[11px] text-[#8FA6FF]">{t.orgSub}</div>
            </div>
          </div>
          <ChevronDown className="h-4 w-4 text-[#8FA6FF]" />
        </div>

        {/* Navigation Group */}
        <div className="mb-2 px-2 font-mono-tabular text-[10px] font-semibold tracking-[0.14em] text-[#8FA6FF]/75 uppercase">
          {t.navMain}
        </div>
        <nav className="space-y-1">
          {mainItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                className={`relative flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition-colors ${
                  active
                    ? "bg-[#1A275A] text-white"
                    : "text-[#BDC7FF]/80 hover:bg-white/[0.05] hover:text-white"
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
                {active && (
                  <span className="absolute right-0 top-2 bottom-2 w-1 rounded-l-full bg-[#FFC93C]" />
                )}
              </button>
            );
          })}
        </nav>

        {/* HRM Parent Group + Sub-tabs */}
        <div className="mt-3 mb-1 px-2 font-mono-tabular text-[10px] font-semibold tracking-[0.14em] text-[#8FA6FF]/75 uppercase">
          {t.navHrmGroup}
        </div>
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => setHrmOpen((o) => !o)}
            className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-sm font-medium transition-colors ${
              isHrmActive
                ? "bg-[#14204D] text-white"
                : "text-[#BDC7FF]/85 hover:bg-white/[0.05] hover:text-white"
            }`}
          >
            <span className="flex items-center gap-3">
              <Briefcase className="h-[18px] w-[18px]" strokeWidth={1.75} />
              <span>{t.navHrmGroup}</span>
            </span>
            <ChevronDown
              className={`h-4 w-4 text-[#8FA6FF] transition-transform ${
                hrmOpen ? "rotate-180" : ""
              }`}
            />
          </button>

          {hrmOpen && (
            <div className="ml-3 space-y-1 border-l border-white/10 pl-2.5">
              {hrmSubItems.map((sub) => {
                const active = activeTab === sub.id;
                return (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => handleSelect(sub.id)}
                    className={`relative flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[13px] font-medium transition-colors ${
                      active
                        ? "bg-[#1A275A] text-white"
                        : "text-[#BDC7FF]/75 hover:bg-white/[0.05] hover:text-white"
                    }`}
                  >
                    {sub.icon}
                    <span className="truncate">{sub.label}</span>
                    {active && (
                      <span className="absolute right-0 top-1.5 bottom-1.5 w-1 rounded-l-full bg-[#FFC93C]" />
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* Account */}
          <button
            type="button"
            onClick={() => handleSelect("account")}
            className={`relative flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition-colors ${
              activeTab === "account"
                ? "bg-[#1A275A] text-white"
                : "text-[#BDC7FF]/80 hover:bg-white/[0.05] hover:text-white"
            }`}
          >
            <UserCog className="h-[18px] w-[18px]" strokeWidth={1.75} />
            <span>{t.navAccount}</span>
            {activeTab === "account" && (
              <span className="absolute right-0 top-2 bottom-2 w-1 rounded-l-full bg-[#FFC93C]" />
            )}
          </button>
        </div>
      </div>

      {/* Bottom Sync Card + User Footer */}
      <div className="space-y-4">
        {canSync && (
          <div className="rounded-2xl bg-gradient-to-br from-[#172D81] to-[#2F5BFF] p-4 shadow-lg">
            <div className="mb-2 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white">
                <Sparkles className="h-3.5 w-3.5 text-[#FFC93C]" />
                {t.syncCardTitle}
              </span>
              <span
                className={`h-2 w-2 rounded-full ${
                  isHealthy ? "bg-[#22C997]" : "bg-[#FF5C7A]"
                }`}
                title={isHealthy ? t.systemOnline : t.systemOffline}
              />
            </div>
            <p className="mb-3 text-[11px] leading-relaxed text-[#DCE3FF]">
              {t.syncCardDesc}
            </p>
            <button
              type="button"
              disabled={syncing}
              onClick={() => {
                onSyncNow();
                onCloseMobile?.();
              }}
              className="flex w-full items-center justify-center gap-1.5 rounded-full bg-[#FFC93C] px-3 py-2 text-xs font-bold text-[#0B1640] transition hover:brightness-105 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
              {syncing ? t.syncing : t.syncNow}
            </button>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-3 px-1">
          <div className="flex min-w-0 items-center gap-2.5">
            <EmployeeAvatar
              maNv={user.ma_nv}
              name={user.full_name}
              size="sm"
              variant="gold"
            />
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-white">
                {user.full_name}
              </div>
              <div className="truncate text-[11px] text-[#8FA6FF]">
                {user.role}{user.ma_nv ? ` · ${user.ma_nv}` : ""}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            title={t.logout}
            className="rounded-lg p-1.5 text-[#8FA6FF] transition hover:bg-white/10 hover:text-white"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop Fixed Sidebar */}
      <div
        className={`fixed inset-y-0 left-0 z-30 hidden transition-transform duration-200 lg:block ${
          desktopHidden ? "-translate-x-full pointer-events-none" : "translate-x-0"
        }`}
      >
        {sidebarContent}
      </div>

      {/* Mobile Slide-Over Drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 flex bg-[#0B1640]/60 backdrop-blur-xs lg:hidden"
          onClick={onCloseMobile}
        >
          <div
            className="h-full shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {sidebarContent}
          </div>
        </div>
      )}
    </>
  );
};
