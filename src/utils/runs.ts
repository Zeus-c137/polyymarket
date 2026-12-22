/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Shared time helpers: platform-day math, countdown formatting, greetings.
 * The check-in calendar and every countdown in the app read the same clock.
 */

/** "06D 14:22:08" — days + clock, zero-padded. Clamps at zero. */
export function formatCountdown(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(remainingMs / 1000));
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${String(days).padStart(2, "0")}D ${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

/** Labeled clock "07h:12m:44s" for the sub-24h daily countdown. */
export function formatClock(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(remainingMs / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(hours)}h:${pad(minutes)}m:${pad(seconds)}s`;
}

/** Time-of-day greeting on platform time (Africa/Nairobi). */
export function getDaypartGreeting(now = new Date()): string {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Africa/Nairobi",
      hour: "numeric",
      hour12: false
    }).format(now)
  );
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

/** Platform timezone — Africa/Nairobi is EAT (UTC+3, no DST), Uganda wall time. */
export const PLATFORM_TIME_ZONE = "Africa/Nairobi";

/** Platform calendar parts for a given instant (m is 0-indexed like Date). */
export function getPlatformDayParts(date = new Date()): { y: number; m: number; d: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: PLATFORM_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return { y: Number(values.year), m: Number(values.month) - 1, d: Number(values.day) };
}

/** Platform day key YYYY-MM-DD for a given instant. */
export function getPlatformDayKey(date = new Date()): string {
  const { y, m, d } = getPlatformDayParts(date);
  return `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Platform yesterday key. The platform offset is constant (no DST), so -24h
 *  always lands on the previous platform calendar day. */
export function getPlatformYesterdayKey(date = new Date()): string {
  return getPlatformDayKey(new Date(date.getTime() - 24 * 3600 * 1000));
}

/** ms until the next platform midnight — the moment the check-in day resets. */
export function msUntilPlatformMidnight(nowMs = Date.now()): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: PLATFORM_TIME_ZONE,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false
    })
      .formatToParts(new Date(nowMs))
      .map((part) => [part.type, part.value])
  );
  // hour12:false can report midnight as "24" — normalize to a 0-86399 range.
  const elapsedSec = (Number(parts.hour) * 3600 + Number(parts.minute) * 60 + Number(parts.second)) % 86400;
  return Math.max(0, 86400 * 1000 - elapsedSec * 1000 - (nowMs % 1000));
}

/** Today on the platform calendar — matches dailyCheckin and ProfileView's todayStr. */
export function getTodayKey(date = new Date()): string {
  return getPlatformDayKey(date);
}
