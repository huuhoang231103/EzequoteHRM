import React, { useEffect, useState } from "react";
import { getStoredToken } from "../api/chamcong";

interface EmployeeAvatarProps {
  maNv?: string | null;
  name: string;
  size?: "sm" | "md" | "lg" | "xl" | "2xl";
  variant?: "brand" | "soft" | "gold";
}

export const EmployeeAvatar: React.FC<EmployeeAvatarProps> = ({
  maNv,
  name,
  size = "sm",
  variant = "soft",
}) => {
  const [failed, setFailed] = useState(false);
  const token = getStoredToken();
  const cleanMaNv = maNv?.trim();

  useEffect(() => {
    setFailed(false);
  }, [cleanMaNv]);

  const sizeClass =
    size === "2xl"
      ? "h-36 w-36 sm:h-44 sm:w-44 rounded-3xl text-4xl"
      : size === "xl"
      ? "h-16 w-16 rounded-2xl text-xl"
      : size === "lg"
      ? "h-12 w-12 rounded-2xl text-base"
      : size === "md"
      ? "h-10 w-10 rounded-xl text-sm"
      : "h-8 w-8 rounded-full text-xs";

  const fallbackColor =
    variant === "brand"
      ? "bg-gradient-to-br from-[#0B1640] to-[#2F5BFF] text-white"
      : variant === "gold"
      ? "bg-[#FFC93C] text-[#0B1640]"
      : "bg-[#EDF1FF] text-[#2F5BFF]";

  const initials = (name || cleanMaNv || "??").slice(0, 2).toUpperCase();

  if (cleanMaNv && token && !failed) {
    return (
      <img
        src={`/api/hrm/avatar/${encodeURIComponent(cleanMaNv)}?token=${encodeURIComponent(token)}`}
        alt={name}
        onError={() => setFailed(true)}
        className={`${sizeClass} shrink-0 border border-[#E4E7F0] bg-[#F5F7FC] object-cover`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} ${fallbackColor} flex shrink-0 items-center justify-center font-bold`}
    >
      {initials}
    </div>
  );
};
