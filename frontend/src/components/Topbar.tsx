import React, { useEffect, useRef } from "react";
import {
  Calendar,
  Database,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Search,
} from "lucide-react";
import type { HealthResponse } from "../types/attendance";
import { type Lang, translations } from "../i18n";

interface TopbarProps {
  lang: Lang;
  onLangChange: (lang: Lang) => void;
  searchQuery: string;
  onSearchChange: (val: string) => void;
  health: HealthResponse | null;
  loading: boolean;
  onRefresh: () => void;
  onOpenMenu: () => void;
  sidebarHidden?: boolean;
  onToggleSidebar?: () => void;
}

export const Topbar: React.FC<TopbarProps> = ({
  lang,
  onLangChange,
  searchQuery,
  onSearchChange,
  health,
  loading,
  onRefresh,
  onOpenMenu,
  sidebarHidden = false,
  onToggleSidebar,
}) => {
  const t = translations[lang];
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  const todayFormatted = new Intl.DateTimeFormat(
    lang === "en" ? "en-GB" : "vi-VN",
    {
      weekday: "short",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }
  ).format(new Date());

  return (
    <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-2.5 border-b border-[#E4E7F0] bg-[#F5F7FC]/90 px-4 py-3 backdrop-blur-md sm:px-6 sm:py-3.5">
      {/* Left: Hamburger (Mobile) + Global Search */}
      <div className="flex w-full items-center gap-2 lg:w-auto lg:flex-1">
        <button
          type="button"
          onClick={onOpenMenu}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#E4E7F0] bg-white text-[#111528] transition hover:border-[#2F5BFF] lg:hidden"
          aria-label="Open menu"
        >
          <Menu className="h-4 w-4" />
        </button>

        {onToggleSidebar && (
          <button
            type="button"
            onClick={onToggleSidebar}
            className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#E4E7F0] bg-white text-[#5A6178] transition hover:border-[#2F5BFF] hover:text-[#2F5BFF] lg:flex"
            title={
              sidebarHidden
                ? lang === "vi"
                  ? "Hiện thanh bên"
                  : "Show sidebar"
                : lang === "vi"
                ? "Ẩn thanh bên"
                : "Hide sidebar"
            }
          >
            {sidebarHidden ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        )}

        <div className="relative flex-1 lg:max-w-md">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9AA0B4]" />
          <input
            ref={inputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={t.searchPlaceholder}
            className="w-full rounded-xl border border-[#E4E7F0] bg-white py-2 pl-10 pr-4 text-sm text-[#111528] placeholder-[#9AA0B4] outline-none transition focus:border-[#2F5BFF] focus:ring-2 focus:ring-[#2F5BFF]/15 sm:pr-14"
          />
          <kbd className="font-mono-tabular pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded-md border border-[#E4E7F0] bg-[#F5F7FC] px-1.5 py-0.5 text-[11px] font-medium text-[#5A6178] sm:block">
            ⌘K
          </kbd>
        </div>
      </div>

      {/* Right Status Pills + EN/VI Switcher */}
      <div className="flex items-center gap-2.5">
        <div className="inline-flex items-center rounded-xl border border-[#E4E7F0] bg-white p-0.5 text-xs font-semibold">
          <button
            type="button"
            onClick={() => onLangChange("vi")}
            className={`rounded-lg px-2.5 py-1 transition ${
              lang === "vi"
                ? "bg-[#0B1640] text-white"
                : "text-[#5A6178] hover:text-[#111528]"
            }`}
          >
            VI
          </button>
          <button
            type="button"
            onClick={() => onLangChange("en")}
            className={`rounded-lg px-2.5 py-1 transition ${
              lang === "en"
                ? "bg-[#0B1640] text-white"
                : "text-[#5A6178] hover:text-[#111528]"
            }`}
          >
            EN
          </button>
        </div>

        <div className="hidden items-center gap-1.5 rounded-xl border border-[#E4E7F0] bg-white px-3 py-1.5 text-xs font-medium text-[#5A6178] sm:flex">
          <Calendar className="h-3.5 w-3.5 text-[#2F5BFF]" />
          <span className="font-mono-tabular">{todayFormatted}</span>
        </div>

        <div
          className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium ${
            health?.status === "ok"
              ? "border-[#22C997]/30 bg-[#22C997]/10 text-[#128562]"
              : "border-[#FF5C7A]/30 bg-[#FF5C7A]/10 text-[#C42B49]"
          }`}
        >
          <Database className="h-3.5 w-3.5" />
          <span>{health?.status === "ok" ? t.systemOnline : t.systemOffline}</span>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#E4E7F0] bg-white text-[#5A6178] transition hover:border-[#2F5BFF] hover:text-[#2F5BFF] disabled:opacity-50"
          title={t.refreshTitle}
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>
    </header>
  );
};
