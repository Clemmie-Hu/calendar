import dayjs from 'dayjs';
import type { CalendarEvent } from '@/types';
import { getDayLunarInfo, type DayLunarInfo } from '@/utils/lunar';

export const WEEKDAY_LABELS: string[] = [
  '周日',
  '周一',
  '周二',
  '周三',
  '周四',
  '周五',
  '周六',
];

export interface MonthCell {
  dateKey: string;
  day: number;
  inMonth: boolean;
  lunar: DayLunarInfo;
}

const pad = (value: number): string => String(value).padStart(2, '0');

export const formatDateKey = (date: Date): string => {
  const month = pad(date.getMonth() + 1);
  const day = pad(date.getDate());
  return `${date.getFullYear()}-${month}-${day}`;
};

export const parseDateKey = (dateKey: string): Date => {
  const [yearText, monthText, dayText] = dateKey.split('-');
  return new Date(Number(yearText), Number(monthText) - 1, Number(dayText));
};

export const getTodayKey = (): string => formatDateKey(new Date());

export const startOfMonth = (date: Date): Date =>
  new Date(date.getFullYear(), date.getMonth(), 1);

export const formatMonthLabel = (year: number, month: number): string =>
  `${year} 年 ${month} 月`;

export const formatDayLabel = (dateKey: string): string => {
  const date = parseDateKey(dateKey);
  return `${date.getMonth() + 1} 月 ${date.getDate()} 日 · ${WEEKDAY_LABELS[date.getDay()]}`;
};

export const formatCreatedAt = (value: string): string =>
  dayjs(value).format('YYYY-MM-DD HH:mm');

export const buildMonthCells = (year: number, month: number): MonthCell[] => {
  const firstDay = new Date(year, month - 1, 1);
  const offset = firstDay.getDay();
  const daysInMonth = new Date(year, month, 0).getDate();
  const totalCells = Math.ceil((offset + daysInMonth) / 7) * 7;
  const cells: MonthCell[] = [];

  for (let index = 0; index < totalCells; index += 1) {
    const date = new Date(year, month - 1, index - offset + 1);
    cells.push({
      dateKey: formatDateKey(date),
      day: date.getDate(),
      inMonth: date.getMonth() === month - 1,
      lunar: getDayLunarInfo(date),
    });
  }

  return cells;
};

export const sortEventsUndoneFirst = (
  events: CalendarEvent[],
): CalendarEvent[] =>
  [...events].sort(
    (a: CalendarEvent, b: CalendarEvent) => Number(a.done) - Number(b.done),
  );

export const groupEventsByDate = (
  events: CalendarEvent[],
): Map<string, CalendarEvent[]> => {
  const grouped = new Map<string, CalendarEvent[]>();
  events.forEach((event) => {
    const list = grouped.get(event.eventDate) ?? [];
    list.push(event);
    grouped.set(event.eventDate, list);
  });
  return grouped;
};

export const getEventStatusColor = (
  event: CalendarEvent,
  todayKey: string,
): string => {
  if (event.done) return 'var(--status-done)';
  return event.eventDate < todayKey
    ? 'var(--status-overdue)'
    : 'var(--status-soon)';
};
