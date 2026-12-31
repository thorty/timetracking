import type { WorkBooking } from '@/types';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export const MAX_DAY_MS = 10 * HOUR;
const MIN_BREAK_MS = 15 * MINUTE;

const clamp = (value: number, max: number) => Math.min(Math.max(value, 0), max);

const floorToMinute = (ms: number) => ms - (ms % MINUTE);

export function dayKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

// Calendar arithmetic, so that days stay at local midnight across DST changes.
export function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

export function startOfWeek(date: Date): Date {
  return addDays(date, -((date.getDay() + 6) % 7));
}

export const isWeekend = (date: Date) => date.getDay() === 0 || date.getDay() === 6;

/**
 * Net working time of one day. The mandatory break (30 min above 6 h presence,
 * 45 min above 9 h) is phased in minute by minute; gaps of at least 15 minutes
 * between bookings count towards it.
 */
export function netWorkMs(bookings: WorkBooking[], now: number): number {
  const blocks = bookings
    .map((b) => ({
      start: Date.parse(b.start),
      end: b.end ? Date.parse(b.end) : Math.max(floorToMinute(now), Date.parse(b.start)),
    }))
    .sort((a, b) => a.start - b.start);
  if (blocks.length === 0) return 0;

  let worked = 0;
  let breaks = 0;
  blocks.forEach((block, index) => {
    worked += block.end - block.start;
    const gap = index > 0 ? block.start - blocks[index - 1].end : 0;
    if (gap >= MIN_BREAK_MS) breaks += gap;
  });

  const presence = blocks[blocks.length - 1].end - blocks[0].start;
  const required = clamp(presence - 6 * HOUR, 30 * MINUTE) + clamp(presence - 9 * HOUR, 15 * MINUTE);
  return worked - clamp(required - breaks, worked);
}

/** Time at which the running day reaches the target, if work continues without further breaks. */
export function targetReachedAt(bookings: WorkBooking[], now: number, targetMs: number): number | null {
  if (!bookings.some((b) => !b.end)) return null;
  const from = floorToMinute(now);
  for (let time = from; time <= from + 24 * HOUR; time += MINUTE) {
    if (netWorkMs(bookings, time) >= targetMs) return time;
  }
  return null;
}

export interface DaySummary {
  date: Date;
  key: string;
  bookings: WorkBooking[];
  absent: boolean;
  targetMs: number;
  totalMs: number;
}

export function summarizeWeek(
  weekStart: Date,
  bookings: WorkBooking[],
  absences: string[],
  weeklyHours: number,
  now: number,
) {
  const dailyMs = (weeklyHours * HOUR) / 5;
  const days: DaySummary[] = Array.from({ length: 7 }, (_, index) => {
    const date = addDays(weekStart, index);
    const key = dayKey(date);
    const own = bookings.filter((b) => dayKey(new Date(b.start)) === key);
    const absent = absences.includes(key);
    return {
      date,
      key,
      bookings: own,
      absent,
      targetMs: isWeekend(date) ? 0 : dailyMs,
      totalMs: absent && own.length === 0 ? dailyMs : netWorkMs(own, now),
    };
  });
  return {
    days,
    dailyMs,
    targetMs: weeklyHours * HOUR,
    totalMs: days.reduce((sum, day) => sum + day.totalMs, 0),
  };
}

export function formatDuration(ms: number): string {
  const minutes = Math.floor(ms / MINUTE);
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')} h`;
}
