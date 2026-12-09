import React from "react";
import { type Lang, translations } from "../i18n";

interface StatusBadgeProps {
  status: string;
  lang?: Lang;
}

const STYLE_MAP: Record<string, { bg: string; text: string; dot: string }> = {
  PRESENT: {
    bg: "bg-[#22C997]/12",
    text: "text-[#128562]",
    dot: "bg-[#22C997]",
  },
  LATE: {
    bg: "bg-[#FFC93C]/20",
    text: "text-[#946800]",
    dot: "bg-[#FFC93C]",
  },
  EARLY_LEAVE: {
    bg: "bg-[#FFC93C]/20",
    text: "text-[#946800]",
    dot: "bg-[#FFC93C]",
  },
  LATE_AND_EARLY: {
    bg: "bg-[#FF5C7A]/12",
    text: "text-[#C42B49]",
    dot: "bg-[#FF5C7A]",
  },
  MISSING_CHECKOUT: {
    bg: "bg-[#FF5C7A]/12",
    text: "text-[#C42B49]",
    dot: "bg-[#FF5C7A]",
  },
  ON_LEAVE: {
    bg: "bg-[#EEF2FF]",
    text: "text-[#203EAF]",
    dot: "bg-[#2F5BFF]",
  },
  ABSENT: {
    bg: "bg-[#F5F7FC]",
    text: "text-[#5A6178]",
    dot: "bg-[#9AA0B4]",
  },
};

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  status,
  lang = "vi",
}) => {
  const t = translations[lang];
  const labelMap: Record<string, string> = {
    PRESENT: t.statusPRESENT,
    LATE: t.statusLATE,
    EARLY_LEAVE: t.statusEARLY_LEAVE,
    LATE_AND_EARLY: t.statusLATE_AND_EARLY,
    MISSING_CHECKOUT: t.statusMISSING_CHECKOUT,
    ON_LEAVE: t.statusON_LEAVE,
    ABSENT: t.statusABSENT,
  };

  const style = STYLE_MAP[status] ?? {
    bg: "bg-[#F5F7FC]",
    text: "text-[#5A6178]",
    dot: "bg-[#9AA0B4]",
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${style.bg} ${style.text}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
      {labelMap[status] ?? status}
    </span>
  );
};
