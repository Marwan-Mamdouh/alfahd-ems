import { Injectable } from '@nestjs/common';

@Injectable()
export class ClockService {
  now(): Date {
    return new Date();
  }
}

/** Formatters are expensive to build; cache one per timezone. */
const timeFormatters = new Map<string, Intl.DateTimeFormat>();
const dateFormatters = new Map<string, Intl.DateTimeFormat>();

/**
 * Returns the calendar date (YYYY-MM-DD) for a given instant evaluated in the specified timezone (default 'Africa/Cairo').
 *
 * The `Intl.DateTimeFormat` instance is cached per timezone: every check-in and
 * check-out calls this, and formatter construction dwarfs `format()` itself.
 */
export function getLocalWorkDate(date: Date, timeZone = 'Africa/Cairo'): string {
  let formatter = dateFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    dateFormatters.set(timeZone, formatter);
  }
  return formatter.format(date); // YYYY-MM-DD
}

function localTimeString(date: Date, timeZone: string): string {
  let formatter = timeFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23', // zero-padded 24h → "HH:MM:SS", lexicographic order == time order
    });
    timeFormatters.set(timeZone, formatter);
  }
  return formatter.format(date);
}

/**
 * Checks whether the given date's local time in timeZone is strictly after cutoffTime ('HH:MM', default '09:00').
 */
export function isAfterCutoff(
  date: Date,
  cutoffTime = '09:00',
  timeZone = 'Africa/Cairo',
): boolean {
  const cutoff = cutoffTime.length === 5 ? `${cutoffTime}:00` : cutoffTime;
  return localTimeString(date, timeZone) > cutoff;
}

/**
 * Checks whether the given date's local time in `timeZone` falls within the inclusive
 * `[startHHmm, endHHmm]` window (`HH:MM` or `HH:MM:SS`, evaluated at second precision so
 * e.g. `17:00:01` is outside a `09:00`–`17:00` window).
 */
export function isWithinWorkHours(
  date: Date,
  startHHmm = '09:00',
  endHHmm = '17:00',
  timeZone = 'Africa/Cairo',
): boolean {
  const start = startHHmm.length === 5 ? `${startHHmm}:00` : startHHmm;
  const end = endHHmm.length === 5 ? `${endHHmm}:00` : endHHmm;
  const current = localTimeString(date, timeZone);
  return current >= start && current <= end;
}

const offsetPartFormatters = new Map<string, Intl.DateTimeFormat>();

function getTimezoneOffsetMs(utcMs: number, timeZone: string): number {
  let formatter = offsetPartFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    offsetPartFormatters.set(timeZone, formatter);
  }
  let year = 0;
  let month = 0;
  let day = 0;
  let hour = 0;
  let minute = 0;
  let second = 0;
  for (const part of formatter.formatToParts(new Date(utcMs))) {
    switch (part.type) {
      case 'year':
        year = Number(part.value);
        break;
      case 'month':
        month = Number(part.value);
        break;
      case 'day':
        day = Number(part.value);
        break;
      case 'hour':
        hour = Number(part.value);
        break;
      case 'minute':
        minute = Number(part.value);
        break;
      case 'second':
        second = Number(part.value);
        break;
    }
  }
  return Date.UTC(year, month - 1, day, hour, minute, second) - utcMs;
}

/**
 * Computes the UTC instant corresponding to local midnight (`00:00:00`) for
 * the given calendar date (`monthIndex` is 0-based, matching `Date.UTC`) in
 * the specified timezone via a two-pass offset lookup for DST boundaries.
 */
export function localMidnightToUtc(
  year: number,
  monthIndex: number,
  day: number,
  timeZone = 'Africa/Cairo',
): Date {
  const naiveUtcMs = Date.UTC(year, monthIndex, day, 0, 0, 0);
  const firstGuessUtcMs = naiveUtcMs - getTimezoneOffsetMs(naiveUtcMs, timeZone);
  return new Date(naiveUtcMs - getTimezoneOffsetMs(firstGuessUtcMs, timeZone));
}

/**
 * Returns the remaining whole seconds until the end of the local calendar day
 * (next local 00:00:00) in the specified timezone, accounting for DST
 * transitions and clamped to at least 1 second so Redis EX TTLs are always
 * strictly positive.
 */
export function getSecondsUntilEndOfLocalDay(date: Date, timeZone = 'Africa/Cairo'): number {
  const [year, month, day] = getLocalWorkDate(date, timeZone).split('-').map(Number);
  const nextLocalMidnightUtc = localMidnightToUtc(year, month - 1, day + 1, timeZone).getTime();
  return Math.max(1, Math.ceil((nextLocalMidnightUtc - date.getTime()) / 1000));
}

/** Full date+time formatters (one per timezone) for report rendering. */
const timestampFormatters = new Map<string, Intl.DateTimeFormat>();

/**
 * Formats an instant as a local wall-clock timestamp ("DD/MM/YYYY, HH:MM:SS",
 * 24h) in the given timezone — reports read as operational Cairo hours instead
 * of shifted UTC ISO strings ("06:00:00Z" for a 09:00 Cairo start).
 * Returns '-' for unparseable input.
 */
export function formatLocalTimestamp(date: Date | string, timeZone = 'Africa/Cairo'): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  if (isNaN(d.getTime())) return '-';
  let formatter = timestampFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    timestampFormatters.set(timeZone, formatter);
  }
  return formatter.format(d);
}
