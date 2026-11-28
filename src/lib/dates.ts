/**
 * Local calendar dates ('YYYY-MM-DD') and their conversion to real instants.
 * The band keeps local wall-clock time, so every device timestamp is interpreted in the phone's time zone.
 */

export type LocalDate = string; // 'YYYY-MM-DD'

const pad = (n: number) => String(n).padStart(2, '0');

export function localDateOf(d: Date): LocalDate {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseLocalDate(s: LocalDate): { year: number; month: number; day: number } {
  const [year, month, day] = s.split('-').map(Number);
  return { year, month, day };
}

/** Real instant (ms) of `minutes` after local midnight of `date` (DST-safe; negative = previous evening). */
export function localTimeMs(date: LocalDate, minutes = 0): number {
  const { year, month, day } = parseLocalDate(date);
  return new Date(year, month - 1, day, 0, minutes).getTime();
}

export function addDays(date: LocalDate, n: number): LocalDate {
  const { year, month, day } = parseLocalDate(date);
  return localDateOf(new Date(year, month - 1, day + n));
}

/** Whole calendar days from `a` to `b` (b − a). */
export function daysBetween(a: LocalDate, b: LocalDate): number {
  const pa = parseLocalDate(a);
  const pb = parseLocalDate(b);
  return Math.round((Date.UTC(pb.year, pb.month - 1, pb.day) - Date.UTC(pa.year, pa.month - 1, pa.day)) / 86_400_000);
}

export const toSec = (ms: number) => Math.floor(ms / 1000);
