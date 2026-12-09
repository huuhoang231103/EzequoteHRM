import React from "react";
import { Award, Briefcase, FileSignature, Laptop } from "lucide-react";
import type { HrmSuiteOverview } from "../types/hrmSuite";
import type { NavTab } from "../types/attendance";
import type { Lang } from "../i18n";

interface Props {
  overview: HrmSuiteOverview | null;
  lang: Lang;
  onNavigate: (tab: NavTab) => void;
}

export const HrmSuiteInsightsRow: React.FC<Props> = ({ overview, lang, onNavigate }) => {
  const isEn = lang === "en";
  const ov = overview ?? {
    contracts_expiring_30d: 0,
    contracts_expired: 0,
    open_lifecycle_tasks: 0,
    open_jobs: 0,
    active_candidates: 0,
    interview_candidates: 0,
    kpi_pending_review: 0,
    kpi_avg_score: null,
    assigned_assets: 0,
    ongoing_trainings: 0,
  };

  const cards = [
    {
      tab: "hrm-contracts" as NavTab,
      badge: isEn ? "CONTRACTS" : "HỢP ĐỒNG",
      badgeCls: "bg-[#FFF6D8] text-[#9A6B00]",
      icon: <FileSignature className="h-4 w-4 text-[#2F5BFF]" />,
      value: ov.contracts_expiring_30d,
      unit: isEn ? "expiring ≤30d" : "sắp hết hạn ≤30đ",
      sub: isEn
        ? `${ov.contracts_expired} expired · ${ov.open_lifecycle_tasks} onboarding tasks`
        : `${ov.contracts_expired} đã hết hạn · ${ov.open_lifecycle_tasks} việc onboarding`,
    },
    {
      tab: "hrm-recruitment" as NavTab,
      badge: isEn ? "RECRUITMENT" : "TUYỂN DỤNG",
      badgeCls: "bg-[#EEF2FF] text-[#2F5BFF]",
      icon: <Briefcase className="h-4 w-4 text-[#2F5BFF]" />,
      value: ov.active_candidates,
      unit: isEn ? "candidates" : "ứng viên",
      sub: isEn
        ? `${ov.open_jobs} open positions · ${ov.interview_candidates} interviewing`
        : `${ov.open_jobs} vị trí đang mở · ${ov.interview_candidates} lịch phỏng vấn`,
    },
    {
      tab: "hrm-assets" as NavTab,
      badge: isEn ? "ASSETS & L&D" : "TÀI SẢN & ĐÀO TẠO",
      badgeCls: "bg-[#E7F9F3] text-[#0E8360]",
      icon: <Laptop className="h-4 w-4 text-[#22C997]" />,
      value: ov.assigned_assets,
      unit: isEn ? "assigned devices" : "thiết bị cấp phát",
      sub: isEn
        ? `${ov.ongoing_trainings} active training courses`
        : `${ov.ongoing_trainings} khóa đào tạo đang triển khai`,
    },
    {
      tab: "hrm-kpi" as NavTab,
      badge: isEn ? "KPI / OKR" : "ĐÁNH GIÁ KPI",
      badgeCls: "bg-[#F3E8FF] text-[#6B21A8]",
      icon: <Award className="h-4 w-4 text-[#7C3AED]" />,
      value: ov.kpi_avg_score !== null ? ov.kpi_avg_score.toFixed(1) : "—",
      unit: isEn ? "avg score" : "điểm TB",
      sub: isEn
        ? `${ov.kpi_pending_review} goals pending review`
        : `${ov.kpi_pending_review} mục tiêu đang chờ duyệt`,
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map((c) => (
        <button
          key={c.tab}
          type="button"
          onClick={() => onNavigate(c.tab)}
          className="group flex flex-col justify-between rounded-[18px] border border-[#E4E7F0] bg-white p-4 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-[#2F5BFF]/40 hover:shadow-md"
        >
          <div className="flex items-center justify-between gap-2">
            <span className={`rounded-full px-2.5 py-0.5 font-mono-tabular text-[10px] font-bold tracking-wider uppercase ${c.badgeCls}`}>
              {c.badge}
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#F5F7FC] transition group-hover:bg-[#EEF2FF]">
              {c.icon}
            </div>
          </div>

          <div className="mt-3 flex items-baseline gap-2">
            <span className="font-kpi text-2xl font-bold text-[#111528]">{c.value}</span>
            <span className="text-xs font-medium text-[#5A6178]">{c.unit}</span>
          </div>

          <div className="mt-1.5 truncate text-xs text-[#5A6178]">{c.sub}</div>
        </button>
      ))}
    </div>
  );
};
