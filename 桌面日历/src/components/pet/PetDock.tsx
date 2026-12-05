import React, { useRef, useState } from 'react';
import { useAutoAnimate } from '@formkit/auto-animate/react';
import BubbleTeaSvg from '@/components/pet/BubbleTeaSvg';
import OnigiriSvg from '@/components/pet/OnigiriSvg';
import RiceCookerSvg from '@/components/pet/RiceCookerSvg';
import { getTodayOutfit, type PetOutfit } from '@/components/pet/wardrobe';
import { usePendingEvents } from '@/api/calendar';
import { startWindowDrag } from '@/lib/window';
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

  const dragOrigin = useRef<{ x: number; y: number } | null>(null);
  const dragged = useRef<boolean>(false);

  const count: number = pendingCount ?? 0;
  const visibleSmall: number = Math.min(count, MAX_SMALL_ONIGIRI);
  const overflow: number = count - visibleSmall;

  const handlePointerDown = (event: React.PointerEvent): void => {
    if (event.button !== 0) return;
    dragOrigin.current = { x: event.clientX, y: event.clientY };
    dragged.current = false;
  };

  const handlePointerMove = (event: React.PointerEvent): void => {
    const origin = dragOrigin.current;
    if (!origin || dragged.current) return;
    const distance = Math.hypot(
      event.clientX - origin.x,
      event.clientY - origin.y,
    );
    if (distance > 5) {
      dragged.current = true;
      void startWindowDrag();
      window.setTimeout(() => {
        dragged.current = false;
      }, 1000);
    }
  };

  const handleClick = (): void => {
    if (dragged.current) return;
    logger.info('展开日历', outfit.name, count);
    onOpen();
  };

  return (
    <>
      <style>{PET_STYLES}</style>
      <div className="absolute right-1 bottom-1 z-50 select-none">
        <button
          type="button"
          id="pet-hotspot"
          className={PET_BASE_CLASS}
          aria-label={count > 0 ? `打开日历，${count} 件未完成` : '打开日历'}
          title={`今日穿着：${outfit.name}（拖动可换位置）`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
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
      </div>
    </>
  );
};

export default PetDock;
