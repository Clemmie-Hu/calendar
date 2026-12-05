import {
  currentMonitor,
  getCurrentWindow,
  PhysicalPosition,
  PhysicalSize,
  primaryMonitor,
} from '@tauri-apps/api/window';
import { invoke } from '@tauri-apps/api/core';

/** 收起：只留宠物（窗口本身紧贴宠物） */
export const COLLAPSED_SIZE = { width: 300, height: 220 };
/** 展开：整块月历 */
export const EXPANDED_SIZE = { width: 900, height: 700 };

const MARGIN = 8;

const win = () => getCurrentWindow();

/** 程序自己挪窗口时，别把它当成「用户拖过」，否则会存下错误位置 */
let suppressAnchorUntil = 0;
const suppressAnchor = (ms = 1200): void => {
  suppressAnchorUntil = Date.now() + ms;
};

/**
 * 以「右下角为锚点」切换窗口尺寸：收起时窗口蹲在屏幕右下，
 * 展开时向左上长出来，宠物位置视觉上不动。
 */
export const applyWindowMode = async (
  mode: 'collapsed' | 'expanded',
): Promise<void> => {
  try {
    const window = win();
    const scale = await window.scaleFactor();
    const position = await window.outerPosition();
    const size = await window.outerSize();
    const monitor = await currentMonitor();

    const target = mode === 'collapsed' ? COLLAPSED_SIZE : EXPANDED_SIZE;
    let width = Math.round(target.width * scale);
    let height = Math.round(target.height * scale);

    if (monitor) {
      const maxWidth = monitor.size.width - Math.round(MARGIN * 2 * scale);
      const maxHeight = monitor.size.height - Math.round(MARGIN * 2 * scale);
      width = Math.min(width, maxWidth);
      height = Math.min(height, maxHeight);
    }

    const nextX = position.x + (size.width - width);
    const nextY = position.y + (size.height - height);

    let targetX = nextX;
    let targetY = Math.max(nextY, 0);
    if (monitor) {
      const margin = Math.round(MARGIN * scale);
      targetX = Math.max(
        targetX,
        monitor.position.x + margin,
      );
      targetY = Math.max(targetY, monitor.position.y + margin);
    }

    suppressAnchor();
    await window.setSize(new PhysicalSize(width, height));
    await window.setPosition(new PhysicalPosition(targetX, targetY));
  } catch (error) {
    console.warn('[桌面日历] 调整窗口失败', error);
  }
};

/** 把窗口摆到主屏右下角（托盘「回到右下角」用；开机摆放由 Rust 侧负责） */
export const parkBottomRight = async (): Promise<void> => {
  try {
    const window = win();
    const scale = await window.scaleFactor();
    const size = await window.outerSize();
    const monitor = await primaryMonitor();
    if (!monitor) return;
    const gap = Math.round(16 * scale);
    const x = monitor.position.x + monitor.size.width - size.width - gap;
    const y = monitor.position.y + monitor.size.height - size.height - gap * 3;
    suppressAnchor();
    await window.setPosition(
      new PhysicalPosition(Math.round(x), Math.round(Math.max(y, 0))),
    );
  } catch (error) {
    console.warn('[桌面日历] 摆放窗口失败', error);
  }
};

/** 按住宠物拖动窗口（原生拖拽，跟手且不触发窗口内选中） */
export const startWindowDrag = async (): Promise<void> => {
  try {
    await win().startDragging();
  } catch (error) {
    console.warn('[桌面日历] 拖动失败', error);
  }
};

/** 正在手动拖动时，别让命中区域的心跳把窗口切成点穿 */
let dragActive = false;
export const setDragActive = (active: boolean): void => {
  dragActive = active;
};
export const isDragActive = (): boolean => dragActive;

export interface HitRegion {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * 告诉 Rust 侧「哪块区域是真的宠物」：这只框以外的透明像素让鼠标穿过去，
 * 摆件才不会变成一块看不见的挡板。
 */
export const reportHitRegion = async (region: HitRegion): Promise<void> => {
  try {
    await invoke('set_hit_region', {
      x: region.x,
      y: region.y,
      width: region.width,
      height: region.height,
    });
  } catch (error) {
    console.warn('[桌面日历] 更新可点区域失败', error);
  }
};

export const setClickThroughEnabled = async (
  enabled: boolean,
): Promise<void> => {
  try {
    await invoke('set_click_through_enabled', { enabled });
  } catch (error) {
    console.warn('[桌面日历] 切换点穿失败', error);
  }
};
