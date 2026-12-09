import React, { useMemo } from 'react';
import type { CalendarEvent, DayStyle } from '@/types';
import { cn } from '@/lib/utils';
import {
  WEEKDAY_LABELS,
  buildMonthCells,
  dayStyleToCss,
  getEventStatusColor,
  groupEventsByDate,
  resolveDayStyle,
  sortEventsUndoneFirst,
} from './calendar-utils';

interface MonthGridProps {
  year: number;
  month: number;
  events: CalendarEvent[];
  dayStyles: DayStyle[];
  selectedDateKey: string | null;
  todayKey: string;
  onSelectDate: (dateKey: string) => void;
}

const MAX_VISIBLE_EVENTS = 3;

const MonthGrid: React.FC<MonthGridProps> = ({
  year,
  month,
  events,
  dayStyles,
  selectedDateKey,
  todayKey,
  onSelectDate,
}) => {
  const cells = useMemo(() => buildMonthCells(year, month), [year, month]);
  const weeks = useMemo<Array<typeof cells>>(() => {
    const rows: Array<typeof cells> = [];
    for (let index = 0; index < cells.length; index += 7) {
      rows.push(cells.slice(index, index + 7));
    }
    return rows;
  }, [cells]);
  const eventsByDate = useMemo(
    () => groupEventsByDate(sortEventsUndoneFirst(events)),
    [events],
  );
  // 按当月周数选行高，让整月刚好铺满面板高度（4 周 / 5 周 / 6 周）
  const rowHeightClass =
    weeks.length >= 6
      ? 'h-[78px]'
      : weeks.length === 5
        ? 'h-[94px]'
        : 'h-[110px]';

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-1.5">
      <div className="grid shrink-0 grid-cols-7 gap-2">
        {WEEKDAY_LABELS.map((label: string) => (
          <div
            key={label}
            className="pb-1 text-center text-xs font-medium text-muted-foreground"
          >
            {label}
          </div>
        ))}
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-1.5">
        {weeks.map((week) => (
          <div
            key={week[0].dateKey}
            className={cn('grid shrink-0 grid-cols-7 gap-1.5', rowHeightClass)}
          >
            {week.map((cell) => {
              const dayEvents = eventsByDate.get(cell.dateKey) ?? [];
              const visibleEvents = dayEvents.slice(0, MAX_VISIBLE_EVENTS);
              const isToday = cell.dateKey === todayKey;
              const isSelected = cell.dateKey === selectedDateKey;
              const hiddenCount = dayEvents.length - MAX_VISIBLE_EVENTS;
              const dayStyle = resolveDayStyle(dayStyles, cell.dateKey);
              const backgroundStyle = dayStyle
                ? { backgroundColor: dayStyleToCss(dayStyle) }
                : undefined;

              if (!cell.inMonth) {
                return (
                  <div
                    key={cell.dateKey}
                    aria-hidden="true"
                    style={backgroundStyle}
                    className="flex min-h-[48px] flex-col rounded-lg border border-border/40 bg-muted/20 p-1.5 text-muted-foreground/40"
                  >
                    <span className="tnum text-base font-semibold">
                      {cell.day}
                    </span>
                  </div>
                );
              }

              return (
                <button
                  key={cell.dateKey}
                  type="button"
                  aria-pressed={isSelected}
                  aria-label={`${cell.dateKey} 日程`}
                  onClick={() => onSelectDate(cell.dateKey)}
                  style={backgroundStyle}
                  className={cn(
                    'flex min-h-[48px] flex-col gap-0.5 rounded-lg border border-border/40 p-1.5 text-left transition-[filter,box-shadow]',
                    'focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                    dayStyle ? 'hover:brightness-95' : 'hover:bg-accent',
                    isToday && 'border-primary',
                    isSelected && 'border-primary ring-2 ring-primary/40',
                  )}
                >
                  <span className="flex items-baseline justify-between gap-1">
                    <span
                      className={cn(
                        'tnum text-base font-semibold leading-none',
                        isToday ? 'text-primary' : 'text-foreground',
                      )}
                    >
                      {cell.day}
                    </span>
                    {cell.lunar.jieqi ? (
                      <span className="truncate text-xs font-bold text-primary">
                        {cell.lunar.jieqi}
                      </span>
                    ) : (
                      <span className="truncate text-xs text-muted-foreground">
                        {cell.lunar.lunarText}
                      </span>
                    )}
                  </span>
                  {dayEvents.length > 0 && (
                    <div className="mt-auto flex flex-col gap-0.5">
                      {visibleEvents.map((event) => (
                        <span
                          key={event.id}
                          className="flex items-center gap-1 text-xs"
                        >
                          <span
                            className="size-1.5 shrink-0 rounded-full"
                            style={{
                              backgroundColor: getEventStatusColor(
                                event,
                                todayKey,
                              ),
                            }}
                          />
                          {event.source === 'feishu' && (
                            <span
                              aria-hidden="true"
                              className="shrink-0 rounded bg-primary/10 px-1 text-[9px] leading-4 text-primary"
                              title={event.content ?? '来自飞书'}
                            >
                              飞书
                            </span>
                          )}
                          <span
                            className={cn(
                              'truncate text-muted-foreground',
                              event.done && 'text-[11px] opacity-70',
                            )}
                          >
                            {event.title}
                          </span>
                        </span>
                      ))}
                      {hiddenCount > 0 && (
                        <span className="text-xs text-muted-foreground">
                          +{hiddenCount}
                        </span>
                      )}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
};

export default MonthGrid;
