import React, { useCallback, useEffect, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import CalendarPanel from '@/components/calendar/CalendarPanel';
import PetDock from '@/components/pet/PetDock';
import {
  applyWindowMode,
  reportHitRegion,
  setClickThroughEnabled,
} from '@/lib/window';
import { logger } from '@/lib/logger';

const OPEN_KEY = 'desktop-calendar:open';

const App: React.FC = () => {
  const [open, setOpen] = useState<boolean>(
    () => sessionStorage.getItem(OPEN_KEY) === '1',
  );

  const handleOpen = useCallback((): void => setOpen(true), []);
  const handleClose = useCallback((): void => setOpen(false), []);

  useEffect(() => {
    sessionStorage.setItem(OPEN_KEY, open ? '1' : '0');
  }, [open]);

  // 收起/展开时同步窗口尺寸，并切换「空白区域点击穿透」
  useEffect(() => {
    void applyWindowMode(open ? 'expanded' : 'collapsed');
  }, [open]);

  useEffect(() => {
    if (open) {
      void setClickThroughEnabled(false);
      return;
    }
    const report = (): void => {
      const element = document.getElementById('pet-hotspot');
      if (!element) return;
      const rect = element.getBoundingClientRect();
      void reportHitRegion({
        x: rect.left,
        y: rect.top,
        width: rect.width,
        height: rect.height,
      });
      void setClickThroughEnabled(true);
    };
    const timer = window.setTimeout(report, 400);
    window.addEventListener('resize', report);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('resize', report);
    };
  }, [open]);

  // Esc 收起日历
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && open) {
        logger.info('Esc 收起日历');
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  // 点到别的窗口就自动收起，摆件不该长时间盖住桌面
  useEffect(() => {
    if (!open) return;
    let unlisten: (() => void) | undefined;
    void getCurrentWindow()
      .onFocusChanged(({ payload: focused }) => {
        if (!focused) setOpen(false);
      })
      .then((fn) => {
        unlisten = fn;
      });
    return () => {
      unlisten?.();
    };
  }, [open]);

  return (
    <div className="h-full w-full overflow-hidden bg-transparent">
      {open ? (
        <CalendarPanel open={open} onClose={handleClose} />
      ) : (
        <PetDock onOpen={handleOpen} />
      )}
    </div>
  );
};

export default App;
