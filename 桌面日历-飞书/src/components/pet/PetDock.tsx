import React, { useEffect, useRef, useState } from 'react';
import { useAutoAnimate } from '@formkit/auto-animate/react';
import { X } from 'lucide-react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { invoke } from '@tauri-apps/api/core';
import { useQueryClient } from '@tanstack/react-query';
import BubbleTeaSvg from '@/components/pet/BubbleTeaSvg';
import OnigiriSvg from '@/components/pet/OnigiriSvg';
import RiceCookerSvg from '@/components/pet/RiceCookerSvg';
import { getTodayOutfit, type PetOutfit } from '@/components/pet/wardrobe';
import {
  CALENDAR_EVENTS_KEY,
  CALENDAR_PENDING_KEY,
  usePendingEvents,
} from '@/api/calendar';
import { startFeishuWatcher } from '@/lib/feishuWatcher';
import { logger } from '@/lib/logger';

const MAX_SMALL_ONIGIRI: number = 5;

const PET_BASE_CLASS: string =
  'pet-button flex items-end gap-2 rounded-3xl p-1 ' +
  'focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none cursor-pointer';

const PET_STYLES: string = `
@keyframes pet-blink {
  0%, 91%, 100% { transform: scaleY(1); }
  94% { transform: scaleY(0.12); }
}
@keyframes pet-tilt {
  0%, 100% { transform: rotate(-2deg); }
  50% { transform: rotate(2deg); }
}
.pet-button {
  transition: transform 0.2s cubic-bezier(0.2, 0.7, 0.2, 1);
}
.pet-button:hover {
  transform: scale(1.04);
}
.pet-button:active {
  transform: scale(0.94);
}
.pet-eye {
  animation: pet-blink 4.6s infinite;
  transform-box: fill-box;
  transform-origin: center;
}
.pet-tilt {
  animation: pet-tilt 5s ease-in-out infinite;
  transform-box: view-box;
  transform-origin: 60px 96px;
}
@media (prefers-reduced-motion: reduce) {
  .pet-button,
  .pet-button:hover,
  .pet-button:active {
    transition: none;
    transform: none;
  }
  .pet-eye,
  .pet-tilt {
    animation: none;
  }
}
`;

const isWeekend = (date: Date): boolean => {
  const day: number = date.getDay();
  return day === 0 || day === 6;
};

export interface PetDockProps {
  onOpen: () => void;
}

const PetDock: React.FC<PetDockProps> = ({ onOpen }) => {
  const [outfit] = useState<PetOutfit>(() => getTodayOutfit(new Date()));
  const [weekend] = useState<boolean>(() => isWeekend(new Date()));
  const [smallsRef] = useAutoAnimate({ duration: 250, easing: 'ease-in-out' });
  const { data: pendingCount } = usePendingEvents();
  const queryClient = useQueryClient();
  const [toast, setToast] = useState<string | null>(null);

  // 飞书零操作触发：你在飞书里发完消息 / 加完表情、手一停，就把那里的日程抓回来
  useEffect(() => {
    const handle = startFeishuWatcher((result) => {
      const fresh = [...(result.inserted ?? []), ...(result.confirmed ?? [])];
      if (!fresh.length) return;
      void queryClient.invalidateQueries({ queryKey: [CALENDAR_EVENTS_KEY] });
      void queryClient.invalidateQueries({ queryKey: [CALENDAR_PENDING_KEY] });
      const first = fresh[0];
      setToast(
        fresh.length === 1
          ? `已记入 ${first.date.slice(5)}：${first.title.slice(0, 12)}`
          : `已记入 ${fresh.length} 条飞书日程`,
      );
    });
    return () => handle.stop();
  }, [queryClient]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 6000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const startPos = useRef<{ x: number; y: number } | null>(null);

  const count: number = pendingCount ?? 0;
  const visibleSmall: number = Math.min(count, MAX_SMALL_ONIGIRI);
  const overflow: number = count - visibleSmall;

  // 按下就交给 Rust 去跟手拖窗口；这里只留一个起点，用来区分「拖」和「点」
  const handlePointerDown = (event: React.PointerEvent<HTMLButtonElement>): void => {
    if (event.button !== 0) return;
    void getCurrentWindow()
      .outerPosition()
      .then((position) => {
        startPos.current = { x: position.x, y: position.y };
      })
      .catch(() => {
        startPos.current = null;
      });
    void invoke('start_drag').catch((error) => logger.warn('拖动失败', error));
  };

  const handleClick = async (): Promise<void> => {
    const origin = startPos.current;
    startPos.current = null;
    if (origin) {
      try {
        const now = await getCurrentWindow().outerPosition();
        if (Math.hypot(now.x - origin.x, now.y - origin.y) > 4) {
          logger.info('拖动完成');
          return;
        }
      } catch {
        /* 读不到位置就当没拖过 */
      }
    }
    logger.info('展开日历', outfit.name, count);
    onOpen();
  };

  const handleQuit = (): void => {
    void invoke('quit_app');
  };

  return (
    <>
      <style>{PET_STYLES}</style>
      <div id="pet-hotspot" className="group absolute right-1 bottom-1 z-50 select-none">
        {toast && (
          <div className="pointer-events-none absolute -top-9 right-2 rounded-full border border-border bg-card/95 px-3 py-1 text-[11px] text-foreground shadow-sm">
            飞书 · {toast}
          </div>
        )}
        <button
          type="button"
          className={PET_BASE_CLASS}
          aria-label={count > 0 ? `打开日历，${count} 件未完成` : '打开日历'}
          title={`今日穿着：${outfit.name}（拖动可换位置）`}
          onPointerDown={handlePointerDown}
          onClick={handleClick}
        >
          {visibleSmall > 0 && (
            <div ref={smallsRef} className="relative flex items-end gap-1 pr-1">
              {Array.from({ length: visibleSmall }, (_value, index) => (
                <span
                  key={index}
                  aria-hidden="true"
                  className={index % 2 === 0 ? '-translate-y-1.5' : undefined}
                >
                  <OnigiriSvg
                    variant="done"
                    className="pet-float h-9 w-9"
                    style={{ animationDelay: `${index * -0.55}s` }}
                  />
                </span>
              ))}
              {overflow > 0 && (
                <span className="absolute -top-3 right-0 rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-semibold text-primary-foreground shadow-sm">
                  +{overflow}
                </span>
              )}
            </div>
          )}
          {weekend ? (
            <RiceCookerSvg
              outfit={outfit}
              className="pet-float h-[100px] w-[100px]"
            />
          ) : (
            <BubbleTeaSvg
              outfit={outfit}
              className="pet-float h-[100px] w-[100px]"
            />
          )}
        </button>
        <button
          type="button"
          id="pet-close"
          aria-label="关闭桌宠"
          title="关闭桌宠"
          onClick={handleQuit}
          className="absolute top-0 right-0 z-10 grid h-[18px] w-[18px] place-items-center rounded-full border border-border bg-card/95 text-muted-foreground opacity-0 shadow-sm transition-opacity group-hover:opacity-100 hover:text-destructive"
        >
          <X className="h-3 w-3" />
        </button>
      </div>
    </>
  );
};

export default PetDock;
