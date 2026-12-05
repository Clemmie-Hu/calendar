import React, { useMemo, useState } from 'react';
import { Check, MessageSquare, Pencil, Plus, Trash2, Undo2 } from 'lucide-react';
import { toast } from 'sonner';
import { invoke } from '@tauri-apps/api/core';
import type { CalendarEvent } from '@/types';
import { logger } from '@/lib/logger';
import { Button } from '@/components/ui/button';
import { Image } from '@/components/ui/image';
import { cn } from '@/lib/utils';
import {
  useDeleteEvent,
  useUpdateEvent,
  getCalendarErrorMessage,
} from '@/api/calendar';
import { formatCreatedAt, formatDayLabel, sortEventsUndoneFirst } from './calendar-utils';

interface DayDetailProps {
  dateKey: string;
  events: CalendarEvent[];
  todayKey: string;
  onEdit: (event: CalendarEvent) => void;
  onCreate: (dateKey: string) => void;
}

const DayDetail: React.FC<DayDetailProps> = ({
  dateKey,
  events,
  todayKey,
  onEdit,
  onCreate,
}) => {
  const updateEvent = useUpdateEvent();
  const deleteEvent = useDeleteEvent();
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  const dayEvents = useMemo(
    () => sortEventsUndoneFirst(
      events.filter((event: CalendarEvent) => event.eventDate === dateKey),
    ),
    [events, dateKey],
  );

  const handleToggleDone = (event: CalendarEvent): void => {
    updateEvent.mutate(
      { id: event.id, done: !event.done },
      {
        onSuccess: () => {
          toast.success(event.done ? '已取消完成' : '已标记完成');
        },
        onError: (error: unknown) => {
          logger.error('更新日程完成状态失败', error);
          toast.error(getCalendarErrorMessage(error, '更新日程失败，请稍后重试'));
        },
      },
    );
  };

  const handleDelete = (event: CalendarEvent): void => {
    deleteEvent.mutate(event.id, {
      onSuccess: () => {
        setConfirmingId(null);
        toast.success('日程已删除');
      },
      onError: (error: unknown) => {
        logger.error('删除日程失败', error);
        toast.error(getCalendarErrorMessage(error, '删除日程失败，请稍后重试'));
      },
    });
  };

  return (
    <aside className="flex w-80 shrink-0 flex-col border-l bg-card">
      <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-foreground">
            {formatDayLabel(dateKey)}
          </p>
          <p className="text-xs text-muted-foreground">
            {dayEvents.length > 0 ? `${dayEvents.length} 条日程` : '暂无日程'}
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          aria-label="为这一天添加日程"
          onClick={() => onCreate(dateKey)}
        >
          <Plus />
          添加
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {dayEvents.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 rounded-lg border border-dashed p-6 text-center">
            <p className="text-sm text-muted-foreground">
              这一天还空着，添一件想做的事吧
            </p>
            <Button
              type="button"
              size="sm"
              onClick={() => onCreate(dateKey)}
              aria-label="为这一天添加日程"
            >
              <Plus />
              添加日程
            </Button>
          </div>
        ) : (
          <ul className="flex flex-col gap-3">
            {dayEvents.map((event) => {
              const isOverdue = !event.done && event.eventDate < todayKey;
              return (
                <li
                  key={event.id}
                  className={cn(
                    'rounded-lg border bg-card shadow-sm',
                    event.done ? 'p-3' : 'p-4',
                    isOverdue && 'border-l-4',
                    event.done && 'opacity-60',
                  )}
                  style={
                    isOverdue
                      ? { borderLeftColor: 'var(--status-overdue)' }
                      : undefined
                  }
                >
                  <div className="space-y-2">
                    <h3
                      className={cn(
                        'break-words text-foreground',
                        event.done
                          ? 'text-xs font-medium line-through'
                          : 'text-base font-semibold',
                      )}
                    >
                      {event.title}
                    </h3>
                    {event.source === 'feishu' && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] text-primary">
                          <MessageSquare className="h-3 w-3" />
                          {event.content || `飞书 · ${event.feishuChatName ?? '会话'}`}
                        </span>
                        {event.feishuLink && (
                          <button
                            type="button"
                            className="text-[11px] text-muted-foreground underline-offset-2 hover:underline"
                            onClick={() => {
                              void invoke('open_link', { url: event.feishuLink }).catch((error) =>
                                logger.warn('打开原消息失败', error),
                              );
                            }}
                          >
                            打开原消息
                          </button>
                        )}
                      </div>
                    )}
                    {event.content && (
                      <p
                        className={cn(
                          'break-words whitespace-pre-wrap text-muted-foreground',
                          event.done ? 'text-xs' : 'text-sm',
                        )}
                      >
                        {event.content}
                      </p>
                    )}
                    {event.imageUrl && (
                      <Image
                        src={event.imageUrl}
                        alt={`${event.title} 的配图`}
                        width={480}
                        height={270}
                        sizes="(max-width: 1024px) 100vw, 288px"
                        className="h-36 w-full rounded-lg object-cover"
                      />
                    )}
                    <p
                      className={cn(
                        'tnum text-muted-foreground',
                        event.done ? 'text-[11px]' : 'text-xs',
                      )}
                    >
                      创建于 {formatCreatedAt(event.createdAt)}
                    </p>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant={event.done ? 'outline' : 'secondary'}
                      aria-label={
                        event.done
                          ? `取消完成 ${event.title}`
                          : `标记完成 ${event.title}`
                      }
                      disabled={updateEvent.isPending}
                      onClick={() => handleToggleDone(event)}
                    >
                      {event.done ? <Undo2 /> : <Check />}
                      {event.done ? '取消完成' : '标记完成'}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      aria-label={`编辑 ${event.title}`}
                      onClick={() => onEdit(event)}
                    >
                      <Pencil />
                      编辑
                    </Button>
                    {confirmingId === event.id ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        aria-label={`确认删除 ${event.title}`}
                        disabled={deleteEvent.isPending}
                        onClick={() => handleDelete(event)}
                      >
                        <Trash2 />
                        确认删除
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        aria-label={`删除 ${event.title}`}
                        onClick={() => setConfirmingId(event.id)}
                      >
                        <Trash2 />
                        删除
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </aside>
  );
};

export default DayDetail;
