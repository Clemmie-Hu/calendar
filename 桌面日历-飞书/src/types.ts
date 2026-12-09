/* 前后端共享的类型写在这里（本地版：数据全部走 SQLite，无网络接口） */

export const EVENT_SCOPES = ['all', 'done', 'undone'] as const;
export type EventScope = (typeof EVENT_SCOPES)[number];
export const isEventScope = (v: string): v is EventScope =>
  (EVENT_SCOPES as readonly string[]).includes(v);
export const EVENT_SCOPE_LABELS: Record<EventScope, string> = {
  all: '全部',
  done: '已完成',
  undone: '未完成',
};

export interface CalendarEvent {
  id: string;
  title: string;
  /** 日程详细内容，最长 300 字 */
  content: string | null;
  /** 配图：本地 data URL */
  imageUrl: string | null;
  /** 日程日期 YYYY-MM-DD */
  eventDate: string;
  done: boolean;
  /** 已经提醒过的剩余天数（5/3/1），防止重复提醒 */
  notifiedDays: number[];
  /** 来源：local=手动新建，feishu=从飞书对话抓来的 */
  source?: 'local' | 'feishu';
  /** 飞书会话名（群名或对方名字） */
  feishuChatName?: string | null;
  /** 飞书里说这句话的人 */
  feishuSender?: string | null;
  /** 跳回原消息的链接 */
  feishuLink?: string | null;
  feishuMessageId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ListEventsResponse {
  items: CalendarEvent[];
}

export interface CreateEventRequest {
  /** 1-200 字 */
  title: string;
  /** 最长 300 字，可空 */
  content?: string | null;
  imageUrl?: string | null;
  /** YYYY-MM-DD */
  eventDate: string;
}

export interface UpdateEventRequest {
  title?: string;
  content?: string | null;
  imageUrl?: string | null;
  eventDate?: string;
  done?: boolean;
}

export type CreateEventResponse = CalendarEvent;
export type UpdateEventResponse = CalendarEvent;
export type DeleteEventResponse = { success: boolean };

/** 日期背景可选的底色（存语义 key，具体色值在前端调色板里） */
export const DAY_STYLE_COLORS = [
  'red',
  'orange',
  'amber',
  'green',
  'teal',
  'blue',
  'violet',
  'gray',
] as const;
export type DayStyleColor = (typeof DAY_STYLE_COLORS)[number];
export const isDayStyleColor = (v: string): v is DayStyleColor =>
  (DAY_STYLE_COLORS as readonly string[]).includes(v);

/** 一条日期背景：给 styleDate 这天上了底色，之后每月同一天号续色并逐月变淡 */
export interface DayStyle {
  id: string;
  /** YYYY-MM-DD，用户当时设置的那一天 */
  styleDate: string;
  color: DayStyleColor;
  createdAt?: string;
}
