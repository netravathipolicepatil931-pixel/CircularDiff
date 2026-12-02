import { CalendarEvent } from '../types';

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function foldIcsLine(line: string): string {
  if (line.length <= 75) return line;
  const parts: string[] = [];
  let cursor = 0;
  while (cursor < line.length) {
    const chunkSize = cursor === 0 ? 75 : 74;
    const chunk = line.slice(cursor, cursor + chunkSize);
    parts.push(cursor === 0 ? chunk : ` ${chunk}`);
    cursor += chunkSize;
  }
  return parts.join('\r\n');
}

function addDaysYmdUtc(dateYmd: string, daysToAdd: number): string {
  const match = dateYmd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return dateYmd.replace(/-/g, '');
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const utc = new Date(Date.UTC(y, m - 1, d + daysToAdd));
  const yy = utc.getUTCFullYear();
  const mm = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(utc.getUTCDate()).padStart(2, '0');
  return `${yy}${mm}${dd}`;
}

function formatIcsDateTime(dateYmd: string, timeHm?: string): { dtStart: string; dtEnd: string } {
  const cleanDate = dateYmd.replace(/-/g, '');
  if (!timeHm || !/^\d{2}:\d{2}$/.test(timeHm)) {
    const nextDate = addDaysYmdUtc(dateYmd, 1);
    return {
      dtStart: `DTSTART;VALUE=DATE:${cleanDate}`,
      dtEnd: `DTEND;VALUE=DATE:${nextDate}`,
    };
  }

  const [hhStr, mmStr] = timeHm.split(':');
  const hh = Number(hhStr);
  const start = `${cleanDate}T${hhStr}${mmStr}00`;
  if (hh >= 23) {
    const nextDate = addDaysYmdUtc(dateYmd, 1);
    return {
      dtStart: `DTSTART:${start}`,
      dtEnd: `DTEND:${nextDate}T00${mmStr}00`,
    };
  }
  const endHour = String(hh + 1).padStart(2, '0');
  return {
    dtStart: `DTSTART:${start}`,
    dtEnd: `DTEND:${cleanDate}T${endHour}${mmStr}00`,
  };
}

/**
 * Generates an RFC 5545 .ics calendar payload compatible with Google Calendar,
 * Apple Calendar, and Microsoft Outlook.
 */
export function buildIcsCalendarString(
  events: CalendarEvent[],
  calendarName = 'CircularDiff Academic Calendar'
): string {
  const dtStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//CircularDiff//University Academic Calendar//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(calendarName)}`,
  ];

  for (const ev of events) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ev.date)) continue;
    const { dtStart, dtEnd } = formatIcsDateTime(ev.date, ev.startTime);
    const safeUid = ev.id.replace(/[^A-Za-z0-9._-]/g, '-');
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${safeUid}@circulardiff.edu`);
    lines.push(`DTSTAMP:${dtStamp}`);
    lines.push(dtStart);
    lines.push(dtEnd);
    lines.push(`SUMMARY:${escapeIcsText(ev.title)}`);
    lines.push(
      `DESCRIPTION:${escapeIcsText(
        `${ev.description}${ev.circularRef ? ` (Source: ${ev.circularRef})` : ''}`
      )}`
    );
    if (ev.location) {
      lines.push(`LOCATION:${escapeIcsText(ev.location)}`);
    }
    lines.push(`CATEGORIES:${escapeIcsText(ev.category)}`);
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return `${lines.map(foldIcsLine).join('\r\n')}\r\n`;
}

export function downloadIcsFile(
  events: CalendarEvent[],
  filename = 'circulardiff-academic-calendar.ics'
): void {
  const content = buildIcsCalendarString(events);
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
