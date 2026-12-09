import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import type { CalendarEvent, DayStyleColor } from '@/types';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  getCalendarErrorMessage,
  useCalendarEvents,
  useClearDayStyle,
  useDayStyles,
  useSetDayStyle,
} from '@/api/calendar';
import { logger } from '@/lib/logger';
import MonthGrid from './MonthGrid';
import DayDetail from './DayDetail';
import EventForm from './EventForm';
import {
  DAY_STYLE_LABELS,
  formatDateKey,
  formatMonthLabel,
  getTodayKey,
  resolveDayStyle,
  startOfMonth,
} from './calendar-utils';

export interface CalendarPanelProps {
  open: boolean;
  onClose: () => void;
}

const PANEL_TITLE: string = '工作加油哇';
const EMPTY_HINT: string = '这个月还没有日程，先写一件想做的事吧';

const MonthGridSkeleton: React.FC = () => (
  <div className="space-y-2">
    <div className="grid grid-cols-7 gap-2">
      {Array.from({ length: 7 }).map((_, index) => (
        <Skeleton key={index} className="mx-auto h-4 w-8" />
      ))}
    </div>
    <div className="grid grid-cols-7 gap-2">
      {Array.from({ length: 42 }).map((_, index) => (
        <Skeleton key={index} className="h-24 w-full rounded-lg" />
      ))}
    </div>
  </div>
);

const CalendarPanel: React.FC<CalendarPanelProps> = ({ open, onClose }) => {
  const [cursor, setCursor] = useState<Date>(() => startOfMonth(new Date()));
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState<boolean>(false);
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);

  const todayKey = getTodayKey();
  const year = cursor.getFullYear();
  const month = cursor.getMonth() + 1;
  const { data, isLoading, isError, refetch } = useCalendarEvents(
    year,
    month,
    'all',
  );

  const events = useMemo(() => data?.items ?? [], [data]);
  const forbidden = data?.forbidden === true;
  const title = PANEL_TITLE;

  const { data: dayStyles = [] } = useDayStyles();
  const setDayStyle = useSetDayStyle();
  const clearDayStyle = useClearDayStyle();
  const selectedStyle = selectedDateKey
    ? resolveDayStyle(dayStyles, selectedDateKey)
    : null;

  const handleSelectDate = (dateKey: string): void => {
    // 点同一天再点一次收起详情；点别的日期直接换过去
    setSelectedDateKey((current) => (current === dateKey ? null : dateKey));
  };

  const handleSetStyle = (dateKey: string, color: DayStyleColor): void => {
    setDayStyle.mutate(
      { date: dateKey, color },
      {
        onSuccess: () => {
          toast.success(
            `已设置为${DAY_STYLE_LABELS[color]}色背景，往后两个月同一号数会逐月变淡`,
          );
        },
        onError: (error: unknown) => {
          logger.error('设置日期背景失败', error);
          toast.error(getCalendarErrorMessage(error, '设置背景失败，请稍后重试'));
        },
      },
    );
  };

  const handleClearStyle = (dateKey: string): void => {
    clearDayStyle.mutate(dateKey, {
      onSuccess: () => {
        toast.success('已清除这一天的背景');
      },
      onError: (error: unknown) => {
        logger.error('清除日期背景失败', error);
        toast.error(getCalendarErrorMessage(error, '清除背景失败，请稍后重试'));
      },
    });
  };

  const defaultDateKey =
    selectedDateKey ??
    (year === Number(todayKey.slice(0, 4)) &&
    month === Number(todayKey.slice(5, 7))
      ? todayKey
      : formatDateKey(cursor));

  const changeMonth = (delta: number): void => {
    setCursor(
      (current) => new Date(current.getFullYear(), current.getMonth() + delta, 1),
    );
    setSelectedDateKey(null);
  };

  const goToday = (): void => {
    setCursor(startOfMonth(new Date()));
    setSelectedDateKey(todayKey);
  };

  const openCreate = (): void => {
    setEditingEvent(null);
    setFormOpen(true);
  };

  const handleEdit = (target: CalendarEvent): void => {
    setEditingEvent(target);
    setFormOpen(true);
  };

  const handleFormOpenChange = (next: boolean): void => {
    setFormOpen(next);
    if (!next) setEditingEvent(null);
  };

  if (!open) return null;

  return (
    <div className="h-full w-full p-2">
      <section
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={{ animationDuration: '200ms' }}
        className="flex h-full w-full flex-col overflow-hidden rounded-xl border bg-card text-card-foreground shadow-2xl animate-in fade-in-0 zoom-in-95 motion-reduce:animate-none"
      >
        <header
          data-tauri-drag-region
          className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3"
        >
          <div className="flex min-w-0 items-center gap-2">
            <h2 className="font-display truncate text-lg text-foreground">
              {title}
            </h2>
            <span className="tnum shrink-0 rounded-md bg-secondary px-2 py-0.5 text-xs text-secondary-foreground">
              {formatMonthLabel(year, month)}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="上一月"
              onClick={() => changeMonth(-1)}
            >
              <ChevronLeft />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="下一月"
              onClick={() => changeMonth(1)}
            >
              <ChevronRight />
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={goToday}>
              今天
            </Button>
            <Button type="button" size="sm" onClick={openCreate}>
              <Plus />
              添加日程
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="关闭日历"
              onClick={onClose}
            >
              <X />
            </Button>
          </div>
        </header>

        <div className="flex min-h-0 flex-1 flex-row">
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-3">
            {isLoading && <MonthGridSkeleton />}

            {!isLoading && isError && (
              <div className="flex h-full flex-col items-center justify-center gap-3 rounded-lg border border-dashed p-6 text-center">
                <p className="text-sm text-muted-foreground">
                  读不到日程：本地服务可能没启动（127.0.0.1:3100）
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    void refetch();
                  }}
                >
                  重新加载
                </Button>
              </div>
            )}

            {!isLoading && !isError && forbidden && (
              <div className="flex h-full flex-col items-center justify-center gap-3 rounded-lg border border-dashed p-6 text-center">
                <p className="text-sm text-muted-foreground">
                  没有访问日历的权限，重新登录后再试一次
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    void refetch();
                  }}
                >
                  重新加载
                </Button>
              </div>
            )}

            {!isLoading && !isError && !forbidden && (
              <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
                <div className="flex min-h-0 flex-1 flex-col">
                  <MonthGrid
                    year={year}
                    month={month}
                    events={events}
                    dayStyles={dayStyles}
                    selectedDateKey={selectedDateKey}
                    todayKey={todayKey}
                    onSelectDate={handleSelectDate}
                  />
                </div>
                {events.length === 0 && (
                  <div className="flex shrink-0 items-center justify-between gap-3 rounded-lg border border-dashed border-border px-3 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm text-foreground">
                        {EMPTY_HINT}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        点右边的按钮，把第一件事写进日历
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      className="shrink-0"
                      onClick={openCreate}
                    >
                      <Plus />
                      添加日程
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>

          {!isLoading && !isError && !forbidden && selectedDateKey && (
            <DayDetail
              dateKey={selectedDateKey}
              events={events}
              todayKey={todayKey}
              dayStyle={selectedStyle}
              onSetStyle={handleSetStyle}
              onClearStyle={handleClearStyle}
              stylePending={setDayStyle.isPending || clearDayStyle.isPending}
              onEdit={handleEdit}
              onCreate={() => {
                setSelectedDateKey(selectedDateKey);
                openCreate();
              }}
            />
          )}
        </div>
      </section>

      <EventForm
        open={formOpen}
        onOpenChange={handleFormOpenChange}
        defaultDate={defaultDateKey}
        event={editingEvent}
      />
    </div>
  );
};

export default CalendarPanel;
