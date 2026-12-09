import dayjs from 'dayjs';
import type { CalendarEvent, DayStyle, DayStyleColor } from '@/types';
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

/* ── 日期背景：设置一次，之后每月同一天号续色并逐月变淡 ── */

/** 底色调色板：莫兰迪 / 低饱和柔和色，value 是 rgb 三元组，方便按透明度拼 rgba */
export const DAY_STYLE_PALETTE: Record<DayStyleColor, string> = {
  red: '196, 139, 159', // 玫瑰灰粉 #c48b9f
  orange: '201, 154, 110', // 陶土橙 #c99a6e
  amber: '194, 188, 122', // 芥末黄 #c2bc7a
  green: '169, 183, 169', // 鼠尾草绿 #a9b7a9
  teal: '143, 179, 174', // 雾青 #8fb3ae
  blue: '183, 195, 214', // 雾蓝 #b7c3d6
  violet: '179, 166, 201', // 淡藕荷 #b3a6c9
  gray: '176, 183, 185', // 柔灰 #b0b7b9
};

export const DAY_STYLE_LABELS: Record<DayStyleColor, string> = {
  red: '红',
  orange: '橙',
  amber: '黄',
  green: '绿',
  teal: '青',
  blue: '蓝',
  violet: '紫',
  gray: '灰',
};

/** 设定当月最实，之后两个月逐月变淡，第 4 个月起彻底不显示 */
export const DAY_STYLE_FADE: readonly number[] = [0.8, 0.42, 0.2];

export interface ResolvedDayStyle {
  color: DayStyleColor;
  alpha: number;
  /** 当初设置的那一天 */
  styleDate: string;
  /** 距离设置月过了几个月，0 = 设置当月 */
  monthsAfter: number;
}

/** 算出某个格子该用哪条背景（同一天号取离它最近的那次设置） */
export const resolveDayStyle = (
  styles: DayStyle[],
  dateKey: string,
): ResolvedDayStyle | null => {
  if (styles.length === 0) return null;
  const date = parseDateKey(dateKey);
  let best: ResolvedDayStyle | null = null;

  for (const style of styles) {
    const origin = parseDateKey(style.styleDate);
    if (origin.getDate() !== date.getDate()) continue;
    const monthsAfter =
      (date.getFullYear() - origin.getFullYear()) * 12 +
      (date.getMonth() - origin.getMonth());
    if (monthsAfter < 0 || monthsAfter >= DAY_STYLE_FADE.length) continue;
    if (best !== null && monthsAfter >= best.monthsAfter) continue;
    best = {
      color: style.color,
      alpha: DAY_STYLE_FADE[monthsAfter],
      styleDate: style.styleDate,
      monthsAfter,
    };
  }

  return best;
};

export const dayStyleToCss = (style: ResolvedDayStyle): string =>
  `rgba(${DAY_STYLE_PALETTE[style.color]}, ${style.alpha})`;
