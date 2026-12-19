"use client";

import React, { useMemo, useState } from "react";
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Minus,
  Plus,
  RotateCcw,
  X,
} from "lucide-react";

interface ScheduledDateTimePickerProps {
  /** Value in "YYYY-MM-DDTHH:mm" (MYT 24-hour format) */
  value: string;
  onChange: (value: string) => void;
  dateLabel?: string;
  timeLabel?: string;
  accentColor?: "sky" | "orange";
}

interface PreferredTimeSlot {
  h24: number;
  m: number;
}

const MAX_PREFERRED_SLOTS = 5;
const PREFERRED_SLOTS_STORAGE_KEY = "sejuk2_preferred_time_slots_v1";

const DEFAULT_PREFERRED_SLOTS: PreferredTimeSlot[] = [
  { h24: 9, m: 0 },
  { h24: 14, m: 0 },
  { h24: 17, m: 0 },
];

const CALENDAR_SHORTCUTS = [
  { label: "Today", daysOffset: 0 },
  { label: "+1 day", daysOffset: 1 },
  { label: "+3 days", daysOffset: 3 },
  { label: "+1 week", daysOffset: 7 },
];

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function formatSlotLabel(slot: PreferredTimeSlot): string {
  const h12 = slot.h24 % 12 === 0 ? 12 : slot.h24 % 12;
  const p = slot.h24 >= 12 ? "PM" : "AM";
  return slot.m === 0 ? `${h12} ${p}` : `${h12}:${pad2(slot.m)} ${p}`;
}

function sortAndDedupeSlots(slots: PreferredTimeSlot[]): PreferredTimeSlot[] {
  const seen = new Set<string>();
  const valid: PreferredTimeSlot[] = [];
  for (const s of slots) {
    if (
      typeof s.h24 === "number" &&
      typeof s.m === "number" &&
      Number.isInteger(s.h24) &&
      Number.isInteger(s.m) &&
      s.h24 >= 0 &&
      s.h24 <= 23 &&
      s.m >= 0 &&
      s.m <= 59
    ) {
      const key = `${s.h24}:${s.m}`;
      if (!seen.has(key)) {
        seen.add(key);
        valid.push({ h24: s.h24, m: s.m });
      }
    }
  }
  valid.sort((a, b) => a.h24 * 60 + a.m - (b.h24 * 60 + b.m));
  return valid.slice(0, MAX_PREFERRED_SLOTS);
}

function loadPreferredSlots(): PreferredTimeSlot[] {
  if (typeof window === "undefined") return DEFAULT_PREFERRED_SLOTS;
  try {
    const raw = window.localStorage.getItem(PREFERRED_SLOTS_STORAGE_KEY);
    if (!raw) return DEFAULT_PREFERRED_SLOTS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_PREFERRED_SLOTS;
    return sortAndDedupeSlots(parsed);
  } catch {
    return DEFAULT_PREFERRED_SLOTS;
  }
}

function savePreferredSlots(slots: PreferredTimeSlot[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      PREFERRED_SLOTS_STORAGE_KEY,
      JSON.stringify(slots)
    );
  } catch {
    // Ignore storage quota / private mode errors
  }
}

function slotsMatchDefault(slots: PreferredTimeSlot[]): boolean {
  if (slots.length !== DEFAULT_PREFERRED_SLOTS.length) return false;
  return slots.every(
    (s, idx) =>
      s.h24 === DEFAULT_PREFERRED_SLOTS[idx].h24 &&
      s.m === DEFAULT_PREFERRED_SLOTS[idx].m
  );
}

function getMytTodayParts(): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kuala_Lumpur",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const get = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value ?? 1);
  return { year: get("year"), month: get("month") - 1, day: get("day") };
}

function parseDateTimeLocal(value: string): {
  year: number;
  month: number;
  day: number;
  hour24: number;
  minute: number;
} {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (match) {
    return {
      year: Number(match[1]),
      month: Number(match[2]) - 1,
      day: Number(match[3]),
      hour24: Number(match[4]),
      minute: Number(match[5]),
    };
  }
  const today = getMytTodayParts();
  return { ...today, hour24: 10, minute: 0 };
}

function formatDateTimeLocal(p: {
  year: number;
  month: number;
  day: number;
  hour24: number;
  minute: number;
}): string {
  return `${p.year}-${pad2(p.month + 1)}-${pad2(p.day)}T${pad2(p.hour24)}:${pad2(p.minute)}`;
}

export function ScheduledDateTimePicker({
  value,
  onChange,
  dateLabel = "Scheduled Date (MYT) *",
  timeLabel = "Scheduled Time (MYT) *",
  accentColor = "sky",
}: ScheduledDateTimePickerProps) {
  const parsed = useMemo(() => parseDateTimeLocal(value), [value]);
  const today = useMemo(() => getMytTodayParts(), []);

  const [openPicker, setOpenPicker] = useState<"date" | "time" | null>(null);
  const [viewYear, setViewYear] = useState(parsed.year);
  const [viewMonth, setViewMonth] = useState(parsed.month);
  const [clockMode, setClockMode] = useState<"hour" | "minute">("hour");
  const [preferredSlots, setPreferredSlots] = useState<PreferredTimeSlot[]>(
    DEFAULT_PREFERRED_SLOTS
  );

  const isOrange = accentColor === "orange";
  const accentBg = isOrange ? "bg-orange-600" : "bg-sky-600";
  const accentBgHover = isOrange ? "hover:bg-orange-700" : "hover:bg-sky-700";
  const accentText = isOrange ? "text-orange-700" : "text-sky-700";
  const accentSoftBg = isOrange ? "bg-orange-50" : "bg-sky-50";
  const accentRing = isOrange ? "ring-orange-500" : "ring-sky-500";
  const accentBorder = isOrange ? "border-orange-500" : "border-sky-500";

  const hour12 = parsed.hour24 % 12 === 0 ? 12 : parsed.hour24 % 12;
  const period: "AM" | "PM" = parsed.hour24 >= 12 ? "PM" : "AM";

  const formattedDate = `${pad2(parsed.day)} ${SHORT_MONTHS[parsed.month]} ${parsed.year}`;
  const formattedTime = `${pad2(hour12)}:${pad2(parsed.minute)} ${period}`;

  const currentSlotExists = preferredSlots.some(
    (s) => s.h24 === parsed.hour24 && s.m === parsed.minute
  );
  const canAddCurrentSlot =
    preferredSlots.length < MAX_PREFERRED_SLOTS && !currentSlotExists;

  function openDateModal() {
    setViewYear(parsed.year);
    setViewMonth(parsed.month);
    setOpenPicker("date");
  }

  function openTimeModal() {
    setClockMode("hour");
    setPreferredSlots(loadPreferredSlots());
    setOpenPicker("time");
  }

  function updateParts(
    patch: Partial<{
      year: number;
      month: number;
      day: number;
      hour24: number;
      minute: number;
    }>
  ) {
    onChange(formatDateTimeLocal({ ...parsed, ...patch }));
  }

  function selectDate(year: number, month: number, day: number) {
    updateParts({ year, month, day });
    setOpenPicker(null);
  }

  function selectTodayOffset(daysOffset: number) {
    const base = new Date(
      Date.UTC(today.year, today.month, today.day + daysOffset)
    );
    const year = base.getUTCFullYear();
    const month = base.getUTCMonth();
    const day = base.getUTCDate();
    setViewYear(year);
    setViewMonth(month);
    selectDate(year, month, day);
  }

  function prevMonth() {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function nextMonth() {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  function setHour12Value(h12: number, p: "AM" | "PM" = period) {
    let h24 = h12 % 12;
    if (p === "PM") h24 += 12;
    updateParts({ hour24: h24 });
  }

  function togglePeriod(nextPeriod: "AM" | "PM") {
    if (nextPeriod === period) return;
    setHour12Value(hour12, nextPeriod);
  }

  function adjustMinute(delta: number) {
    const next = (parsed.minute + delta + 60) % 60;
    updateParts({ minute: next });
  }

  function handleAddCurrentSlot() {
    if (!canAddCurrentSlot) return;
    const next = sortAndDedupeSlots([
      ...preferredSlots,
      { h24: parsed.hour24, m: parsed.minute },
    ]);
    setPreferredSlots(next);
    savePreferredSlots(next);
  }

  function handleRemoveSlot(target: PreferredTimeSlot) {
    const next = preferredSlots.filter(
      (s) => !(s.h24 === target.h24 && s.m === target.m)
    );
    setPreferredSlots(next);
    savePreferredSlots(next);
  }

  function handleResetSlots() {
    setPreferredSlots(DEFAULT_PREFERRED_SLOTS);
    savePreferredSlots(DEFAULT_PREFERRED_SLOTS);
  }

  // Build calendar grid cells
  const firstDayOfWeek = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const calendarCells: (number | null)[] = [
    ...Array.from({ length: firstDayOfWeek }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  // Clock dial geometry (240px container -> radius 92px for numbers)
  const clockHandAngle =
    clockMode === "hour" ? (hour12 % 12) * 30 : parsed.minute * 6;

  const dialItems =
    clockMode === "hour"
      ? [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((h, idx) => ({
          value: h,
          label: String(h),
          angleDeg: idx * 30,
          selected: h === hour12,
        }))
      : [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55].map((m, idx) => ({
          value: m,
          label: pad2(m),
          angleDeg: idx * 30,
          selected: m === parsed.minute,
        }));

  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        {/* Column 1: Date */}
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            {dateLabel}
          </label>
          <button
            type="button"
            onClick={openDateModal}
            aria-label="Pick scheduled date"
            className={`flex w-full items-center justify-between gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-left text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 focus:outline-none focus:ring-2 ${accentRing}`}
          >
            <span className="truncate">{formattedDate}</span>
            <Calendar className={`h-4 w-4 shrink-0 ${accentText}`} />
          </button>
        </div>

        {/* Column 2: Time */}
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            {timeLabel}
          </label>
          <button
            type="button"
            onClick={openTimeModal}
            aria-label="Pick scheduled time"
            className={`flex w-full items-center justify-between gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-left text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 focus:outline-none focus:ring-2 ${accentRing}`}
          >
            <span className="truncate">{formattedTime}</span>
            <Clock className={`h-4 w-4 shrink-0 ${accentText}`} />
          </button>
        </div>
      </div>

      {/* Enlarged Calendar Modal */}
      {openPicker === "date" && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 p-4"
          onClick={() => setOpenPicker(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className={`flex items-center justify-between px-5 py-4 ${accentSoftBg} border-b border-slate-100`}
            >
              <div className="flex items-center gap-2">
                <Calendar className={`h-5 w-5 ${accentText}`} />
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Select Date (MYT)
                  </h3>
                  <p className="text-xs text-slate-600">{formattedDate}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpenPicker(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/80 hover:text-slate-600"
                aria-label="Close calendar"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Month Navigation */}
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={prevMonth}
                  className="rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-100"
                  aria-label="Previous month"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <div className="text-base font-bold text-slate-900">
                  {MONTH_NAMES[viewMonth]} {viewYear}
                </div>
                <button
                  type="button"
                  onClick={nextMonth}
                  className="rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-100"
                  aria-label="Next month"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
              </div>

              {/* Weekday Headers */}
              <div className="grid grid-cols-7 gap-1 text-center text-xs font-semibold text-slate-400">
                {WEEKDAYS.map((wd) => (
                  <div key={wd} className="py-1">
                    {wd}
                  </div>
                ))}
              </div>

              {/* Enlarged Day Grid */}
              <div className="grid grid-cols-7 gap-1.5">
                {calendarCells.map((dayNum, idx) => {
                  if (dayNum === null) {
                    return <div key={`empty-${idx}`} className="h-10" />;
                  }
                  const isSelected =
                    viewYear === parsed.year &&
                    viewMonth === parsed.month &&
                    dayNum === parsed.day;
                  const isToday =
                    viewYear === today.year &&
                    viewMonth === today.month &&
                    dayNum === today.day;

                  return (
                    <button
                      key={dayNum}
                      type="button"
                      onClick={() => selectDate(viewYear, viewMonth, dayNum)}
                      className={`h-10 w-full rounded-xl text-sm font-semibold transition-colors ${
                        isSelected
                          ? `${accentBg} text-white shadow-sm`
                          : isToday
                            ? `${accentSoftBg} ${accentText} border ${accentBorder}`
                            : "text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      {dayNum}
                    </button>
                  );
                })}
              </div>

              {/* Quick Date Shortcuts: Today, +1 day, +3 days, +1 week */}
              <div className="space-y-3 border-t border-slate-100 pt-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {CALENDAR_SHORTCUTS.map((sc) => (
                    <button
                      key={sc.label}
                      type="button"
                      onClick={() => selectTodayOffset(sc.daysOffset)}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      {sc.label}
                    </button>
                  ))}
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setOpenPicker(null)}
                    className={`rounded-lg px-4 py-1.5 text-xs font-semibold text-white ${accentBg} ${accentBgHover}`}
                  >
                    Done
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Visual Clock Time Picker Modal */}
      {openPicker === "time" && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 p-4"
          onClick={() => setOpenPicker(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Digital Time Header */}
            <div
              className={`px-5 py-4 ${accentSoftBg} border-b border-slate-100`}
            >
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <Clock className={`h-4 w-4 ${accentText}`} />
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Select {clockMode === "hour" ? "Hour" : "Minute"} (MYT)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setOpenPicker(null)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-white/80 hover:text-slate-600"
                  aria-label="Close clock picker"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setClockMode("hour")}
                  className={`rounded-xl px-4 py-2 font-mono text-3xl font-bold transition-colors ${
                    clockMode === "hour"
                      ? `${accentBg} text-white shadow-sm`
                      : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  {pad2(hour12)}
                </button>
                <span className="font-mono text-3xl font-bold text-slate-400">
                  :
                </span>
                <button
                  type="button"
                  onClick={() => setClockMode("minute")}
                  className={`rounded-xl px-4 py-2 font-mono text-3xl font-bold transition-colors ${
                    clockMode === "minute"
                      ? `${accentBg} text-white shadow-sm`
                      : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  {pad2(parsed.minute)}
                </button>

                <div className="ml-2 flex flex-col gap-1">
                  {(["AM", "PM"] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => togglePeriod(p)}
                      className={`rounded-lg px-2.5 py-1 text-xs font-bold transition-colors ${
                        period === p
                          ? `${accentBg} text-white`
                          : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="p-5 space-y-4">
              {/* Interactive Analog Clock Face */}
              <div className="relative mx-auto h-60 w-60 rounded-full bg-slate-100 border border-slate-200 select-none">
                {/* Clock Hand */}
                <div
                  className="pointer-events-none absolute left-1/2 top-1/2 origin-bottom"
                  style={{
                    width: "2px",
                    height: "84px",
                    transform: `translate(-50%, -100%) rotate(${clockHandAngle}deg)`,
                  }}
                >
                  <div className={`h-full w-full ${accentBg} rounded-full`} />
                </div>

                {/* Center Pin */}
                <div
                  className={`pointer-events-none absolute left-1/2 top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full ${accentBg}`}
                />

                {/* Dial Numbers */}
                {dialItems.map((item) => {
                  const rad = ((item.angleDeg - 90) * Math.PI) / 180;
                  const radius = 92;
                  const x = 120 + radius * Math.cos(rad);
                  const y = 120 + radius * Math.sin(rad);

                  return (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => {
                        if (clockMode === "hour") {
                          setHour12Value(item.value);
                          setClockMode("minute");
                        } else {
                          updateParts({ minute: item.value });
                        }
                      }}
                      style={{
                        left: `${x}px`,
                        top: `${y}px`,
                      }}
                      className={`absolute flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full text-sm font-semibold transition-colors ${
                        item.selected
                          ? `${accentBg} text-white shadow-sm`
                          : "text-slate-700 hover:bg-slate-200/80"
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>

              {/* Fine Minute Stepper when in Minute Mode */}
              {clockMode === "minute" && (
                <div className="flex items-center justify-center gap-3 text-xs text-slate-600">
                  <button
                    type="button"
                    onClick={() => adjustMinute(-1)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <Minus className="h-3.5 w-3.5" />1 min
                  </button>
                  <span className="font-mono font-semibold text-slate-800">
                    Exact: :{pad2(parsed.minute)}
                  </span>
                  <button
                    type="button"
                    onClick={() => adjustMinute(1)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <Plus className="h-3.5 w-3.5" />1 min
                  </button>
                </div>
              )}

              {/* Customizable Preferred Time Slots (up to 5) */}
              <div className="space-y-2.5 border-t border-slate-100 pt-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Preferred Slots ({preferredSlots.length}/{MAX_PREFERRED_SLOTS})
                  </span>
                  <div className="flex items-center gap-2">
                    {!slotsMatchDefault(preferredSlots) && (
                      <button
                        type="button"
                        onClick={handleResetSlots}
                        title="Reset to default slots"
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-800"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Reset
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={!canAddCurrentSlot}
                      onClick={handleAddCurrentSlot}
                      title={
                        currentSlotExists
                          ? "Current time is already saved"
                          : preferredSlots.length >= MAX_PREFERRED_SLOTS
                            ? "Max 5 preferred slots reached — remove one first"
                            : "Save currently dialed time as a preferred slot"
                      }
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                        canAddCurrentSlot
                          ? `${accentSoftBg} ${accentText} border-current hover:opacity-85`
                          : "border-slate-200 bg-slate-50 text-slate-400 cursor-not-allowed"
                      }`}
                    >
                      <Plus className="h-3 w-3" />
                      Save {formatSlotLabel({ h24: parsed.hour24, m: parsed.minute })}
                    </button>
                  </div>
                </div>

                {preferredSlots.length === 0 ? (
                  <p className="text-[11px] text-slate-400">
                    No preferred slots saved. Dial a time above and click Save to add up to 5.
                  </p>
                ) : (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {preferredSlots.map((slot) => {
                      const label = formatSlotLabel(slot);
                      const isActive =
                        slot.h24 === parsed.hour24 && slot.m === parsed.minute;
                      return (
                        <div
                          key={`${slot.h24}:${slot.m}`}
                          className={`inline-flex items-center rounded-lg border text-xs font-semibold transition-colors ${
                            isActive
                              ? `${accentSoftBg} ${accentBorder} ${accentText}`
                              : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              updateParts({ hour24: slot.h24, minute: slot.m })
                            }
                            className="pl-2.5 pr-1 py-1"
                          >
                            {label}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveSlot(slot)}
                            aria-label={`Remove ${label} slot`}
                            title={`Remove ${label}`}
                            className="pr-1.5 pl-0.5 py-1 text-slate-400 hover:text-rose-600"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={() => setOpenPicker(null)}
                    className={`rounded-lg px-4 py-1.5 text-xs font-semibold text-white ${accentBg} ${accentBgHover}`}
                  >
                    Done
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
