import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CalendarEvent,
  CreateEventRequest,
  DayStyle,
  DayStyleColor,
  DeleteEventResponse,
  EventScope,
  UpdateEventRequest,
} from '@/types';

/**
 * 本机后端（Express + PostgreSQL）：
 *   D:\Program Files\豆包\桌面日历-飞书\server  →  http://127.0.0.1:3101
 * 与桌面日历（3100）各用各的库，互不干扰。
 */
const API_BASE = import.meta.env.VITE_API_BASE ?? 'http://127.0.0.1:3101';

export const CALENDAR_EVENTS_KEY = 'calendar-events';
export const CALENDAR_PENDING_KEY = 'calendar-pending';
export const CALENDAR_DAY_STYLES_KEY = 'calendar-day-styles';

export interface CalendarEventsResult {
  items: CalendarEvent[];
  forbidden: boolean;
}

export interface UpdateEventInput extends UpdateEventRequest {
  id: string;
}

interface ApiErrorBody {
  error?: { code?: string; message?: string };
}

export const getCalendarErrorMessage = (
  error: unknown,
  fallback: string,
): string => {
  if (error instanceof Error && error.message.trim()) return error.message;
  return fallback;
};

const request = async <T>(
  path: string,
  init?: RequestInit,
): Promise<T> => {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    throw new Error('连不上本地服务（127.0.0.1:3101），检查后端是否在运行');
  }

  const text = await response.text();
  const data: unknown = text ? JSON.parse(text) : null;

  if (!response.ok) {
    const body = data as ApiErrorBody | null;
    throw new Error(body?.error?.message ?? `请求失败（${response.status}）`);
  }
  return data as T;
};

export const fetchCalendarEvents = async (
  year: number,
  month: number,
  scope: EventScope,
): Promise<CalendarEventsResult> => {
  const query = new URLSearchParams({
    year: String(year),
    month: String(month),
    scope,
  });
  const data = await request<{ items: CalendarEvent[] }>(
    `/api/calendar/events?${query.toString()}`,
  );
  return { items: data.items ?? [], forbidden: false };
};

export const fetchPendingCount = async (): Promise<number> => {
  const data = await request<{ count: number }>(
    '/api/calendar/pending-summary',
  );
  return data.count ?? 0;
};

export const createEvent = (
  payload: CreateEventRequest,
): Promise<CalendarEvent> =>
  request<CalendarEvent>('/api/calendar/events', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const updateEvent = ({
  id,
  ...patch
}: UpdateEventInput): Promise<CalendarEvent> =>
  request<CalendarEvent>(`/api/calendar/events/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });

export const deleteEvent = (id: string): Promise<DeleteEventResponse> =>
  request<DeleteEventResponse>(`/api/calendar/events/${id}`, {
    method: 'DELETE',
  });

/* ── 日期背景 ── */

export const fetchDayStyles = async (): Promise<DayStyle[]> => {
  const data = await request<{ items: DayStyle[] }>('/api/calendar/day-styles');
  return data.items ?? [];
};

export const setDayStyle = (
  date: string,
  color: DayStyleColor,
): Promise<DayStyle> =>
  request<DayStyle>('/api/calendar/day-styles', {
    method: 'PUT',
    body: JSON.stringify({ date, color }),
  });

export const clearDayStyle = (date: string): Promise<{ success: boolean }> =>
  request<{ success: boolean }>(`/api/calendar/day-styles/${date}`, {
    method: 'DELETE',
  });

export const useCalendarEvents = (
  year: number,
  month: number,
  scope: EventScope,
) =>
  useQuery({
    queryKey: [CALENDAR_EVENTS_KEY, year, month, scope],
    queryFn: () => fetchCalendarEvents(year, month, scope),
    retry: false,
  });

export const usePendingEvents = () =>
  useQuery({
    queryKey: [CALENDAR_PENDING_KEY],
    queryFn: fetchPendingCount,
    retry: false,
    refetchInterval: 60_000,
  });

export const useDayStyles = () =>
  useQuery({
    queryKey: [CALENDAR_DAY_STYLES_KEY],
    queryFn: fetchDayStyles,
    retry: false,
  });

const useInvalidateCalendar = (): (() => void) => {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: [CALENDAR_EVENTS_KEY] });
    void queryClient.invalidateQueries({ queryKey: [CALENDAR_PENDING_KEY] });
  };
};

export const useCreateEvent = () => {
  const invalidate = useInvalidateCalendar();
  return useMutation({
    mutationFn: createEvent,
    retry: false,
    onSuccess: invalidate,
  });
};

export const useUpdateEvent = () => {
  const invalidate = useInvalidateCalendar();
  return useMutation({
    mutationFn: updateEvent,
    retry: false,
    onSuccess: invalidate,
  });
};

export const useDeleteEvent = () => {
  const invalidate = useInvalidateCalendar();
  return useMutation({
    mutationFn: deleteEvent,
    retry: false,
    onSuccess: invalidate,
  });
};

const useInvalidateDayStyles = (): (() => void) => {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: [CALENDAR_DAY_STYLES_KEY] });
  };
};

export const useSetDayStyle = () => {
  const invalidate = useInvalidateDayStyles();
  return useMutation({
    mutationFn: ({ date, color }: { date: string; color: DayStyleColor }) =>
      setDayStyle(date, color),
    retry: false,
    onSuccess: invalidate,
  });
};

export const useClearDayStyle = () => {
  const invalidate = useInvalidateDayStyles();
  return useMutation({
    mutationFn: clearDayStyle,
    retry: false,
    onSuccess: invalidate,
  });
};
