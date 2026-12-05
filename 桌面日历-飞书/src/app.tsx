import React, { useCallback, useEffect, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import CalendarPanel from '@/components/calendar/CalendarPanel';
import PetDock from '@/components/pet/PetDock';
import {
  applyWindowMode,
  isDragActive,
  reportHitRegion,
  setClickThroughEnabled,
} from '@/lib/window';
import { logger } from '@/lib/logger';

const App: React.FC = () => {
  // 每次启动都先收着（只露宠物）；sessionStorage 在 WebView2 里会跨进程留存，
  // 用它恢复会让程序一开就铺开在桌面上
  const [open, setOpen] = useState<boolean>(false);

  const handleOpen = useCallback((): void => setOpen(true), []);
  const handleClose = useCallback((): void => setOpen(false), []);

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
      if (isDragActive()) return;
      const element = document.getElementById('pet-hotspot');
      if (!element) return;
      const rect = element.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) return;
      // 关闭按钮可能悬在宠物框外，两者取并集，保证都落在可点范围里
      const closeRect = document.getElementById('pet-close')?.getBoundingClientRect();
      const left = closeRect ? Math.min(rect.left, closeRect.left) : rect.left;
      const top = closeRect ? Math.min(rect.top, closeRect.top) : rect.top;
      const right = closeRect ? Math.max(rect.right, closeRect.right) : rect.right;
      const bottom = closeRect ? Math.max(rect.bottom, closeRect.bottom) : rect.bottom;
      const pad = 8;
      void reportHitRegion({
        x: left - pad,
        y: top - pad,
        width: right - left + pad * 2,
        height: bottom - top + pad * 2,
      });
      void setClickThroughEnabled(true);
    };
    const timer = window.setTimeout(report, 400);
    const ticker = window.setInterval(report, 700);
    window.addEventListener('resize', report);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(ticker);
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
