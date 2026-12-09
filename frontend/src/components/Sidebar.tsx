import React, { useEffect, useState } from "react";
import {
  Award,
  Briefcase,
  Calculator,
  CalendarCheck2,
  CalendarClock,
  CalendarDays,
  CalendarRange,
  Camera,
  ChevronDown,
  Clock,
  Clock3,
  FileArchive,
  FileSignature,
  IdCard,
  Laptop,
  LayoutDashboard,
  LogOut,
  Network,
  UserCog,
  UserPlus,
  X,
} from "lucide-react";
import {
  type HealthResponse,
  type NavTab,
  type UserInfo,
} from "../types/attendance";
import { type Lang, translations } from "../i18n";
import { EmployeeAvatar } from "./EmployeeAvatar";

interface SidebarProps {
  lang: Lang;
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  health?: HealthResponse | null;
  syncing?: boolean;
  onSyncNow?: () => void;
  user: UserInfo;
  onLogout: () => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
  desktopHidden?: boolean;
  pendingLeaveCount?: number;
  expiringContractCount?: number;
}

const TIME_TABS: NavTab[] = [
  "attendance",
  "leave",
  "hrm-shifts",
  "hrm-timesheet",
  "hrm-monthly",
  "hrm-overtime",
  "hrm-calendar",
];

const PEOPLE_TABS: NavTab[] = [
  "hrm-employees",
  "hrm-orgchart",
  "hrm-contracts",
  "hrm-recruitment",
  "hrm-kpi",
  "hrm-assets",
  "hrm-docs",
];

export const Sidebar: React.FC<SidebarProps> = ({
  lang,
  activeTab,
  onSelectTab,
  user,
  onLogout,
  mobileOpen = false,
  onCloseMobile,
  desktopHidden = false,
  pendingLeaveCount = 0,
  expiringContractCount = 0,
}) => {
  const t = translations[lang];
  const isTimeActive = TIME_TABS.includes(activeTab);
  const isPeopleActive = PEOPLE_TABS.includes(activeTab);

  const [timeOpen, setTimeOpen] = useState(true);
  const [peopleOpen, setPeopleOpen] = useState(true);

  useEffect(() => {
    if (isTimeActive) setTimeOpen(true);
    if (isPeopleActive) setPeopleOpen(true);
  }, [isTimeActive, isPeopleActive]);

  const timeItems: { id: NavTab; label: string; icon: React.ReactNode }[] = [
    {
      id: "attendance",
      label: t.navAttendance,
      icon: <Camera className="h-[16px] w-[16px] shrink-0" strokeWidth={1.75} />,
    },
    {
      id: "leave",
      label: t.navLeave,
      icon: <CalendarCheck2 className="h-[16px] w-[16px] shrink-0" strokeWidth={1.75} />,
    },
    {
      id: "hrm-shifts",
      label: t.navHrmShifts,
      icon: <CalendarRange className="h-[16px] w-[16px] shrink-0" strokeWidth={1.75} />,
    },
    {
      id: "hrm-timesheet",
      label: t.navHrmTimesheet,
      icon: <Calculator className="h-[16px] w-[16px] shrink-0" strokeWidth={1.75} />,
    },
    {
      id: "hrm-monthly",
      label: t.navHrmMonthly,
      icon: <CalendarClock className="h-[16px] w-[16px] shrink-0" strokeWidth={1.75} />,
    },
    {
      id: "hrm-overtime",
      label: t.navHrmOvertime,
      icon: <Clock3 className="h-[16px] w-[16px] shrink-0" strokeWidth={1.75} />,
    },
    {
      id: "hrm-calendar",
      label: t.navHrmCalendar,
      icon: <CalendarDays className="h-[16px] w-[16px] shrink-0" strokeWidth={1.75} />,
    },
  ];

  const peopleItems: { id: NavTab; label: string; icon: React.ReactNode }[] = [
    {
      id: "hrm-employees",
      label: t.navHrmEmployees,
      icon: <IdCard className="h-[16px] w-[16px] shrink-0" strokeWidth={1.75} />,
    },
    {
      id: "hrm-orgchart",
      label: t.navHrmOrgChart,
      icon: <Network className="h-[16px] w-[16px] shrink-0" strokeWidth={1.75} />,
    },
    {
      id: "hrm-contracts",
      label: t.navHrmContracts,
      icon: <FileSignature className="h-[16px] w-[16px] shrink-0" strokeWidth={1.75} />,
    },
    {
      id: "hrm-recruitment",
      label: t.navHrmRecruitment,
      icon: <UserPlus className="h-[16px] w-[16px] shrink-0" strokeWidth={1.75} />,
    },
    {
      id: "hrm-kpi",
      label: t.navHrmKpi,
      icon: <Award className="h-[16px] w-[16px] shrink-0" strokeWidth={1.75} />,
    },
    {
      id: "hrm-assets",
      label: t.navHrmAssets,
      icon: <Laptop className="h-[16px] w-[16px] shrink-0" strokeWidth={1.75} />,
    },
    {
      id: "hrm-docs",
      label: t.navHrmDocs,
      icon: <FileArchive className="h-[16px] w-[16px] shrink-0" strokeWidth={1.75} />,
    },
  ];

  const handleSelect = (tab: NavTab) => {
    onSelectTab(tab);
    onCloseMobile?.();
  };

  const sidebarContent = (
    <aside className="flex h-full w-[256px] flex-col overflow-hidden bg-[#0B1640] px-4 py-5 text-white lg:w-[236px]">
      {/* Fixed Top: Brand + Org Switcher + Dashboard */}
      <div className="shrink-0">
        <div className="mb-4 flex items-center justify-between px-2">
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

        <div className="mb-4 flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.06] px-3 py-2">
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

        {/* 1. Dashboard (Pinned Top) */}
        <button
          type="button"
          onClick={() => handleSelect("dashboard")}
          className={`relative flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition-colors ${
            activeTab === "dashboard"
              ? "bg-[#1A275A] text-white"
              : "text-[#BDC7FF]/85 hover:bg-white/[0.05] hover:text-white"
          }`}
        >
          <LayoutDashboard className="h-[18px] w-[18px] shrink-0" strokeWidth={1.75} />
          <span>{t.navDashboard}</span>
          {activeTab === "dashboard" && (
            <span className="absolute right-0 top-2 bottom-2 w-1 rounded-l-full bg-[#FFC93C]" />
          )}
        </button>
      </div>

      {/* Scrollable Middle: 2 Accordion Groups */}
      <div className="mt-3 min-h-0 flex-1 space-y-2 overflow-y-auto pr-1 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-white/20 hover:[&::-webkit-scrollbar-thumb]:bg-white/35">
        {/* 2. Time & Attendance Group */}
        <div>
          <button
            type="button"
            onClick={() => setTimeOpen((o) => !o)}
            className={`mb-1 flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-semibold tracking-wide transition-colors ${
              isTimeActive
                ? "bg-[#14204D] text-white"
                : "text-[#8FA6FF] hover:bg-white/[0.05] hover:text-white"
            }`}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <Clock className="h-[16px] w-[16px] shrink-0" strokeWidth={1.75} />
              <span className="truncate">{t.navTimeGroup}</span>
            </span>
            <ChevronDown
              className={`h-3.5 w-3.5 shrink-0 transition-transform ${
                timeOpen ? "rotate-180" : ""
              }`}
            />
          </button>

          {timeOpen && (
            <div className="ml-3 space-y-0.5 border-l border-white/10 pl-2.5">
              {timeItems.map((item) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelect(item.id)}
                    className={`relative flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[13px] font-medium transition-colors ${
                      active
                        ? "bg-[#1A275A] text-white"
                        : "text-[#BDC7FF]/75 hover:bg-white/[0.05] hover:text-white"
                    }`}
                  >
                    {item.icon}
                    <span className="truncate flex-1">{item.label}</span>
                    {item.id === "leave" && pendingLeaveCount > 0 && (
                      <span className="rounded-full bg-[#FF5C7A] px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold text-white">
                        {pendingLeaveCount}
                      </span>
                    )}
                    {item.id === "hrm-contracts" && expiringContractCount > 0 && (
                      <span className="rounded-full bg-[#FFC93C] px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold text-[#0B1640]">
                        {expiringContractCount}
                      </span>
                    )}
                    {active && (
                      <span className="absolute right-0 top-1.5 bottom-1.5 w-1 rounded-l-full bg-[#FFC93C]" />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* 3. People & HR Group */}
        <div>
          <button
            type="button"
            onClick={() => setPeopleOpen((o) => !o)}
            className={`mb-1 flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-semibold tracking-wide transition-colors ${
              isPeopleActive
                ? "bg-[#14204D] text-white"
                : "text-[#8FA6FF] hover:bg-white/[0.05] hover:text-white"
            }`}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <Briefcase className="h-[16px] w-[16px] shrink-0" strokeWidth={1.75} />
              <span className="truncate">{t.navPeopleGroup}</span>
            </span>
            <ChevronDown
              className={`h-3.5 w-3.5 shrink-0 transition-transform ${
                peopleOpen ? "rotate-180" : ""
              }`}
            />
          </button>

          {peopleOpen && (
            <div className="ml-3 space-y-0.5 border-l border-white/10 pl-2.5">
              {peopleItems.map((item) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelect(item.id)}
                    className={`relative flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[13px] font-medium transition-colors ${
                      active
                        ? "bg-[#1A275A] text-white"
                        : "text-[#BDC7FF]/75 hover:bg-white/[0.05] hover:text-white"
                    }`}
                  >
                    {item.icon}
                    <span className="truncate flex-1">{item.label}</span>
                    {item.id === "leave" && pendingLeaveCount > 0 && (
                      <span className="rounded-full bg-[#FF5C7A] px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold text-white">
                        {pendingLeaveCount}
                      </span>
                    )}
                    {item.id === "hrm-contracts" && expiringContractCount > 0 && (
                      <span className="rounded-full bg-[#FFC93C] px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold text-[#0B1640]">
                        {expiringContractCount}
                      </span>
                    )}
                    {active && (
                      <span className="absolute right-0 top-1.5 bottom-1.5 w-1 rounded-l-full bg-[#FFC93C]" />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Fixed Bottom: Account + User Footer */}
      <div className="mt-2 shrink-0 space-y-3 border-t border-white/10 pt-2.5">
        <button
          type="button"
          onClick={() => handleSelect("account")}
          className={`relative flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm font-medium transition-colors ${
            activeTab === "account"
              ? "bg-[#1A275A] text-white"
              : "text-[#BDC7FF]/80 hover:bg-white/[0.05] hover:text-white"
          }`}
        >
          <UserCog className="h-[18px] w-[18px] shrink-0" strokeWidth={1.75} />
          <span>{t.navAccount}</span>
          {activeTab === "account" && (
            <span className="absolute right-0 top-2 bottom-2 w-1 rounded-l-full bg-[#FFC93C]" />
          )}
        </button>

        <div className="flex items-center justify-between gap-2 px-1">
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
      <div
        className={`fixed inset-y-0 left-0 z-30 hidden transition-transform duration-200 lg:block ${
          desktopHidden ? "-translate-x-full pointer-events-none" : "translate-x-0"
        }`}
      >
        {sidebarContent}
      </div>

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
