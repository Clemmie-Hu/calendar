/**
 * 中国法定节假日（国务院办公厅每年公布，含调休）
 * 只维护放假区间与调休上班日，界面按区间给整段假期做标记。
 * 数据来源：国务院办公厅关于 2025 / 2026 / 2027 年部分节假日安排的通知
 */

export type HolidayKey =
  | 'newyear'
  | 'spring'
  | 'qingming'
  | 'labour'
  | 'duanwu'
  | 'midautumn'
  | 'national';

export interface HolidayMeta {
  key: HolidayKey;
  name: string;
  /** 水印色（低饱和，与日期背景色板同调） */
  color: string;
  /** 文字色（同色系加深，保证可读） */
  text: string;
}

export const HOLIDAY_META: Record<HolidayKey, HolidayMeta> = {
  newyear: { key: 'newyear', name: '元旦', color: '#9fb3cd', text: '#6d86a6' },
  spring: { key: 'spring', name: '春节', color: '#c98a94', text: '#a5626d' },
  qingming: { key: 'qingming', name: '清明', color: '#d2a5ad', text: '#a5707c' },
  labour: { key: 'labour', name: '劳动节', color: '#c99f63', text: '#a2783a' },
  duanwu: { key: 'duanwu', name: '端午', color: '#7fab9f', text: '#558075' },
  midautumn: { key: 'midautumn', name: '中秋', color: '#bfb56e', text: '#8f863f' },
  national: { key: 'national', name: '国庆', color: '#b06f6b', text: '#8d4f4b' },
};

export interface HolidayPeriod {
  key: HolidayKey;
  /** 放假第一天，YYYY-MM-DD */
  start: string;
  /** 放假最后一天，YYYY-MM-DD（含当天） */
  end: string;
}

/** 放假区间（含调休连休） */
export const HOLIDAY_PERIODS: HolidayPeriod[] = [
  // 2025
  { key: 'newyear', start: '2025-01-01', end: '2025-01-01' },
  { key: 'spring', start: '2025-01-28', end: '2025-02-04' },
  { key: 'qingming', start: '2025-04-04', end: '2025-04-06' },
  { key: 'labour', start: '2025-05-01', end: '2025-05-05' },
  { key: 'duanwu', start: '2025-05-31', end: '2025-06-02' },
  { key: 'national', start: '2025-10-01', end: '2025-10-08' },
  // 2026
  { key: 'newyear', start: '2026-01-01', end: '2026-01-03' },
  { key: 'spring', start: '2026-02-15', end: '2026-02-23' },
  { key: 'qingming', start: '2026-04-04', end: '2026-04-06' },
  { key: 'labour', start: '2026-05-01', end: '2026-05-05' },
  { key: 'duanwu', start: '2026-06-19', end: '2026-06-21' },
  { key: 'midautumn', start: '2026-09-25', end: '2026-09-27' },
  { key: 'national', start: '2026-10-01', end: '2026-10-07' },
  // 2027
  { key: 'newyear', start: '2027-01-01', end: '2027-01-03' },
  { key: 'spring', start: '2027-02-05', end: '2027-02-13' },
  { key: 'qingming', start: '2027-04-03', end: '2027-04-05' },
  { key: 'labour', start: '2027-05-01', end: '2027-05-05' },
  { key: 'duanwu', start: '2027-06-09', end: '2027-06-09' },
  { key: 'midautumn', start: '2027-09-15', end: '2027-09-15' },
  { key: 'national', start: '2027-10-01', end: '2027-10-07' },
];

/** 调休上班的周末 */
export const MAKEUP_WORKDAYS: string[] = [
  // 2025
  '2025-01-26', '2025-02-08', '2025-04-27', '2025-09-28', '2025-10-11',
  // 2026
  '2026-01-04', '2026-02-14', '2026-02-28', '2026-05-09', '2026-09-20', '2026-10-10',
  // 2027
  '2027-01-31', '2027-02-14', '2027-05-08', '2027-09-26', '2027-10-09',
];

/** 取某天所在的假期区间；不在假期内返回 null */
export function getHolidayOf(dateKey: string): HolidayPeriod | null {
  for (const period of HOLIDAY_PERIODS) {
    if (dateKey >= period.start && dateKey <= period.end) {
      return period;
    }
  }
  return null;
}

/** 是否调休上班日 */
export function isMakeupWorkday(dateKey: string): boolean {
  return MAKEUP_WORKDAYS.includes(dateKey);
}

/** 假期首日（用于决定是否在格子里显示节日名） */
export function isHolidayFirstDay(period: HolidayPeriod, dateKey: string): boolean {
  return period.start === dateKey;
}
