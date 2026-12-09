import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  deleteHrmHoliday,
  fetchHrmHolidays,
  UnauthorizedError,
  upsertHrmHoliday,
} from "../api/chamcong";
import type { Lang } from "../i18n";
import {
  type HrmHolidayRecord,
  isAdminOrHr,
  type UserInfo,
} from "../types/attendance";

interface HrmCalendarPageProps {
  lang: Lang;
  user: UserInfo;
  onUnauthorized: () => void;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export const HrmCalendarPage: React.FC<HrmCalendarPageProps> = ({
  lang,
  user,
  onUnauthorized,
}) => {
  const isVi = lang === "vi";
  const canEdit = isAdminOrHr(user);

  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [holidays, setHolidays] = useState<HrmHolidayRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedDate, setSelectedDate] = useState<string>(
    `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`
  );
  const [holidayName, setHolidayName] = useState("");
  const [isPaid, setIsPaid] = useState(true);
  const [note, setNote] = useState("");
  const [listScope, setListScope] = useState<"YEAR" | "MONTH">("YEAR");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchHrmHolidays(year);
      setHolidays(data);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to load holidays");
    } finally {
      setLoading(false);
    }
  }, [year, onUnauthorized]);

  useEffect(() => {
    load();
  }, [load]);

  const holidayMap = useMemo(() => {
    const m = new Map<string, HrmHolidayRecord>();
    for (const h of holidays) {
      m.set(h.holiday_date, h);
    }
    return m;
  }, [holidays]);

  const displayedHolidays = useMemo(() => {
    if (listScope === "YEAR") return holidays;
    const prefix = `${year}-${pad2(month)}-`;
    return holidays.filter((h) => h.holiday_date.startsWith(prefix));
  }, [holidays, listScope, year, month]);

  const calendarCells = useMemo(() => {
    const firstDay = new Date(year, month - 1, 1);
    const daysInMonth = new Date(year, month, 0).getDate();
    // Monday-first grid (0 = Mon ... 6 = Sun)
    const startOffset = (firstDay.getDay() + 6) % 7;
    const cells: (number | null)[] = [];
    for (let i = 0; i < startOffset; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(d);
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [year, month]);

  const handleSelectDay = (day: number) => {
    const dateStr = `${year}-${pad2(month)}-${pad2(day)}`;
    setSelectedDate(dateStr);
    const existing = holidayMap.get(dateStr);
    if (existing) {
      setHolidayName(existing.name);
      setIsPaid(existing.is_paid);
      setNote(existing.note ?? "");
    } else {
      setHolidayName("");
      setIsPaid(true);
      setNote("");
    }
  };

  const handleSaveHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || !holidayName.trim() || !selectedDate) return;
    setSaving(true);
    setError(null);
    try {
      await upsertHrmHoliday({
        holiday_date: selectedDate,
        name: holidayName.trim(),
        is_paid: isPaid,
        note: note.trim() || null,
      });
      await load();
      setHolidayName("");
      setNote("");
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to save holiday");
    } finally {
      setSaving(false);
    }
  };

  const handleSeedFixedVn = async () => {
    if (!canEdit) return;
    setSaving(true);
    setError(null);
    const fixed: { date: string; name: string }[] = [
      { date: `${year}-01-01`, name: isVi ? "Tết Dương lịch" : "New Year's Day" },
      { date: `${year}-04-30`, name: isVi ? "Ngày Giải phóng miền Nam" : "Reunification Day" },
      { date: `${year}-05-01`, name: isVi ? "Ngày Quốc tế Lao động" : "International Workers' Day" },
      { date: `${year}-09-02`, name: isVi ? "Ngày Quốc khánh" : "National Day" },
      { date: `${year}-11-24`, name: isVi ? "Ngày Văn hóa Việt Nam" : "Vietnam Culture Day" },
    ];

    const lunarByYear: Record<number, { date: string; name: string }[]> = {
      2025: [
        { date: "2025-01-28", name: isVi ? "Tết Nguyên Đán (29 Tết)" : "Lunar New Year's Eve" },
        { date: "2025-01-29", name: isVi ? "Mùng 1 Tết Nguyên Đán" : "Lunar New Year (Day 1)" },
        { date: "2025-01-30", name: isVi ? "Mùng 2 Tết Nguyên Đán" : "Lunar New Year (Day 2)" },
        { date: "2025-01-31", name: isVi ? "Mùng 3 Tết Nguyên Đán" : "Lunar New Year (Day 3)" },
        { date: "2025-02-01", name: isVi ? "Mùng 4 Tết Nguyên Đán" : "Lunar New Year (Day 4)" },
        { date: "2025-04-07", name: isVi ? "Giỗ Tổ Hùng Vương (10/3 ÂL)" : "Hung Kings' Commemoration" },
      ],
      2026: [
        { date: "2026-02-16", name: isVi ? "Tết Nguyên Đán (29 Tết)" : "Lunar New Year's Eve" },
        { date: "2026-02-17", name: isVi ? "Mùng 1 Tết Nguyên Đán" : "Lunar New Year (Day 1)" },
        { date: "2026-02-18", name: isVi ? "Mùng 2 Tết Nguyên Đán" : "Lunar New Year (Day 2)" },
        { date: "2026-02-19", name: isVi ? "Mùng 3 Tết Nguyên Đán" : "Lunar New Year (Day 3)" },
        { date: "2026-02-20", name: isVi ? "Mùng 4 Tết Nguyên Đán" : "Lunar New Year (Day 4)" },
        { date: "2026-04-26", name: isVi ? "Giỗ Tổ Hùng Vương (10/3 ÂL)" : "Hung Kings' Commemoration" },
        { date: "2026-04-27", name: isVi ? "Nghỉ bù Giỗ Tổ Hùng Vương" : "Hung Kings' Day (Observed)" },
      ],
      2027: [
        { date: "2027-02-05", name: isVi ? "Tết Nguyên Đán (29 Tết)" : "Lunar New Year's Eve" },
        { date: "2027-02-06", name: isVi ? "Mùng 1 Tết Nguyên Đán" : "Lunar New Year (Day 1)" },
        { date: "2027-02-07", name: isVi ? "Mùng 2 Tết Nguyên Đán" : "Lunar New Year (Day 2)" },
        { date: "2027-02-08", name: isVi ? "Mùng 3 Tết Nguyên Đán" : "Lunar New Year (Day 3)" },
        { date: "2027-02-09", name: isVi ? "Mùng 4 Tết Nguyên Đán" : "Lunar New Year (Day 4)" },
        { date: "2027-04-16", name: isVi ? "Giỗ Tổ Hùng Vương (10/3 ÂL)" : "Hung Kings' Commemoration" },
      ],
      2028: [
        { date: "2028-01-25", name: isVi ? "Tết Nguyên Đán (29 Tết)" : "Lunar New Year's Eve" },
        { date: "2028-01-26", name: isVi ? "Mùng 1 Tết Nguyên Đán" : "Lunar New Year (Day 1)" },
        { date: "2028-01-27", name: isVi ? "Mùng 2 Tết Nguyên Đán" : "Lunar New Year (Day 2)" },
        { date: "2028-01-28", name: isVi ? "Mùng 3 Tết Nguyên Đán" : "Lunar New Year (Day 3)" },
        { date: "2028-01-29", name: isVi ? "Mùng 4 Tết Nguyên Đán" : "Lunar New Year (Day 4)" },
        { date: "2028-04-04", name: isVi ? "Giỗ Tổ Hùng Vương (10/3 ÂL)" : "Hung Kings' Commemoration" },
      ],
    };

    const allToSeed = [...fixed, ...(lunarByYear[year] ?? [])];
    try {
      for (const item of allToSeed) {
        if (!holidayMap.has(item.date)) {
          await upsertHrmHoliday({
            holiday_date: item.date,
            name: item.name,
            is_paid: true,
          });
        }
      }
      await load();
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to seed holidays");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!canEdit || id <= 0) return;
    setSaving(true);
    setError(null);
    try {
      await deleteHrmHoliday(id);
      await load();
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to delete holiday");
    } finally {
      setSaving(false);
    }
  };

  const prevMonth = () => {
    if (month === 1) {
      setMonth(12);
      setYear((y) => y - 1);
    } else {
      setMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (month === 12) {
      setMonth(1);
      setYear((y) => y + 1);
    } else {
      setMonth((m) => m + 1);
    }
  };

  const weekHeaders = isVi
    ? ["T2", "T3", "T4", "T5", "T6", "T7", "CN"]
    : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

  return (
    <div className="space-y-4">
      {error && (
        <div className="rounded-2xl border border-[#FF5C7A]/30 bg-[#FF5C7A]/10 px-4 py-3 text-xs font-medium text-[#C42B49]">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Interactive Calendar (Left 2 cols) */}
        <div className="rounded-[18px] border border-[#E4E7F0] bg-white p-5 shadow-[0_6px_24px_rgba(11,22,64,0.05)] lg:col-span-2">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CalendarDays className="h-5 w-5 text-[#2F5BFF]" />
              <h2 className="font-kpi text-lg font-bold text-[#111528]">
                {isVi ? `Tháng ${month}/${year}` : `${pad2(month)}/${year}`}
              </h2>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={prevMonth}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E4E7F0] hover:bg-[#F5F7FC]"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <select
                value={year}
                onChange={(e) => setYear(Number(e.target.value))}
                className="rounded-lg border border-[#E4E7F0] bg-[#F5F7FC] px-2.5 py-1 text-xs font-semibold text-[#111528] outline-none"
              >
                {[2025, 2026, 2027, 2028].map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={nextMonth}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E4E7F0] hover:bg-[#F5F7FC]"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-2 text-center text-[11px] font-bold text-[#5A6178]">
            {weekHeaders.map((w) => (
              <div key={w} className="py-1">
                {w}
              </div>
            ))}
          </div>

          <div className="mt-1 grid grid-cols-7 gap-2">
            {calendarCells.map((day, idx) => {
              if (!day) {
                return <div key={`empty-${idx}`} className="min-h-[68px]" />;
              }
              const dateStr = `${year}-${pad2(month)}-${pad2(day)}`;
              const holiday = holidayMap.get(dateStr);
              const isSelected = selectedDate === dateStr;
              const colIdx = idx % 7;
              const isWeekend = colIdx === 5 || colIdx === 6;

              return (
                <button
                  key={dateStr}
                  type="button"
                  onClick={() => handleSelectDay(day)}
                  className={`flex min-h-[68px] flex-col justify-between rounded-xl border p-2 text-left transition ${
                    holiday
                      ? "border-[#FFC93C] bg-[#FFF8E6] text-[#8F5D00]"
                      : isSelected
                      ? "border-[#2F5BFF] bg-[#EDF1FF]"
                      : isWeekend
                      ? "border-[#E4E7F0] bg-[#F5F7FC] text-[#9AA0B4]"
                      : "border-[#E4E7F0] bg-white hover:border-[#2F5BFF]/50"
                  }`}
                >
                  <span className="font-mono-tabular text-xs font-bold">
                    {day}
                  </span>
                  {holiday && (
                    <span className="line-clamp-2 text-[10px] font-semibold leading-tight text-[#B87D14]">
                      {holiday.name}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Panel: Admin Add/Edit + Year Holiday List */}
        <div className="space-y-4">
          {canEdit && (
            <form
              onSubmit={handleSaveHoliday}
              className="rounded-[18px] border border-[#E4E7F0] bg-white p-5 shadow-[0_6px_24px_rgba(11,22,64,0.05)]"
            >
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="font-kpi text-sm font-bold text-[#111528]">
                  {isVi ? "Thêm / Cập nhật ngày lễ" : "Add / Edit Holiday"}
                </h3>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSeedFixedVn}
                  className="inline-flex items-center gap-1 rounded-full bg-[#EEF2FF] px-2.5 py-1 text-[11px] font-semibold text-[#2F5BFF] hover:bg-[#DFE7FF] disabled:opacity-50"
                >
                  <Sparkles className="h-3 w-3" />
                  {isVi ? "Nạp lễ VN" : "Seed VN Holidays"}
                </button>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="mb-1 block font-semibold text-[#5A6178]">
                    {isVi ? "Ngày lễ" : "Date"}
                  </label>
                  <input
                    type="date"
                    required
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    className="font-mono-tabular w-full rounded-xl border border-[#E4E7F0] bg-[#F5F7FC] px-3 py-2 text-xs font-semibold text-[#111528] outline-none focus:border-[#2F5BFF]"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#5A6178]">
                    {isVi ? "Tên ngày lễ" : "Holiday Name"}
                  </label>
                  <input
                    type="text"
                    required
                    placeholder={isVi ? "VD: Giỗ Tổ Hùng Vương" : "e.g. National Day"}
                    value={holidayName}
                    onChange={(e) => setHolidayName(e.target.value)}
                    className="w-full rounded-xl border border-[#E4E7F0] bg-[#F5F7FC] px-3 py-2 text-xs font-semibold text-[#111528] outline-none focus:border-[#2F5BFF]"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#5A6178]">
                    {isVi ? "Ghi chú" : "Note"}
                  </label>
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    className="w-full rounded-xl border border-[#E4E7F0] bg-[#F5F7FC] px-3 py-2 text-xs text-[#111528] outline-none focus:border-[#2F5BFF]"
                  />
                </div>
                <label className="flex items-center gap-2 font-semibold text-[#111528]">
                  <input
                    type="checkbox"
                    checked={isPaid}
                    onChange={(e) => setIsPaid(e.target.checked)}
                    className="h-4 w-4 rounded accent-[#2F5BFF]"
                  />
                  {isVi ? "Nghỉ hưởng nguyên lương" : "Paid holiday"}
                </label>

                <button
                  type="submit"
                  disabled={saving}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#2F5BFF] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#203EAF] disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" />
                  {saving
                    ? isVi
                      ? "Đang lưu..."
                      : "Saving..."
                    : isVi
                    ? "Lưu ngày lễ"
                    : "Save Holiday"}
                </button>
              </div>
            </form>
          )}

          {/* List of Holidays in Selected Year / Month */}
          <div className="rounded-[18px] border border-[#E4E7F0] bg-white p-5 shadow-[0_6px_24px_rgba(11,22,64,0.05)]">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h3 className="font-kpi text-sm font-bold text-[#111528]">
                  {listScope === "MONTH"
                    ? isVi
                      ? `Ngày lễ ${pad2(month)}/${year}`
                      : `Holidays ${pad2(month)}/${year}`
                    : isVi
                    ? `Ngày lễ năm ${year}`
                    : `Holidays in ${year}`}
                </h3>
                <span className="font-mono-tabular text-xs font-semibold text-[#2F5BFF]">
                  {displayedHolidays.length}
                </span>
              </div>

              <div className="inline-flex rounded-lg border border-[#E4E7F0] bg-[#F5F7FC] p-0.5 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setListScope("MONTH")}
                  className={`rounded-md px-2 py-0.5 transition ${
                    listScope === "MONTH"
                      ? "bg-[#0B1640] text-white"
                      : "text-[#5A6178] hover:text-[#111528]"
                  }`}
                >
                  {isVi ? "Trong tháng" : "Month"}
                </button>
                <button
                  type="button"
                  onClick={() => setListScope("YEAR")}
                  className={`rounded-md px-2 py-0.5 transition ${
                    listScope === "YEAR"
                      ? "bg-[#0B1640] text-white"
                      : "text-[#5A6178] hover:text-[#111528]"
                  }`}
                >
                  {isVi ? "Cả năm" : "Year"}
                </button>
              </div>
            </div>

            {loading ? (
              <div className="py-6 text-center text-xs text-[#5A6178]">
                {isVi ? "Đang tải..." : "Loading..."}
              </div>
            ) : displayedHolidays.length === 0 ? (
              <div className="py-6 text-center text-xs text-[#5A6178]">
                {isVi ? "Chưa có ngày lễ nào." : "No holidays configured."}
              </div>
            ) : (
              <div className="max-h-[340px] space-y-2 overflow-y-auto pr-1">
                {displayedHolidays.map((h) => (
                  <div
                    key={`${h.source}-${h.id}-${h.holiday_date}`}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[#E4E7F0] bg-[#F8FAFF] px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-[#111528] truncate">
                        {h.name}
                      </div>
                      <div className="font-mono-tabular text-[11px] text-[#5A6178]">
                        {h.holiday_date} ·{" "}
                        {h.is_paid
                          ? isVi
                            ? "Có lương"
                            : "Paid"
                          : isVi
                          ? "Không lương"
                          : "Unpaid"}
                      </div>
                    </div>
                    {canEdit && h.source === "chamcong" && h.id > 0 && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleDelete(h.id)}
                        className="rounded-lg p-1.5 text-[#C42B49] hover:bg-[#FFF0F3] disabled:opacity-40"
                        title={isVi ? "Xóa" : "Delete"}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
