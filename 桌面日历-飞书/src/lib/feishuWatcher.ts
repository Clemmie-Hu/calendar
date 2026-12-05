/**
 * 飞书「零操作」触发器：
 *   不用你按任何键、也不用一直扫。
 *   只看两件事——前台是不是飞书、你手停了几秒；
 *   你刚在飞书里动过手（打字/点表情/发消息），停手 2.5 秒后抓一次最近 10 分钟。
 *
 * 抓取抛给本机后端（127.0.0.1:3101），后端用你自己的飞书身份只读，规则判定后落库。
 */
import { invoke } from '@tauri-apps/api/core';
import { logger } from '@/lib/logger';

const TICK_MS = 500;
const IDLE_DONE_MS = 2500; // 停手多久算「这一段操作结束」
const INPUT_ACTIVE_MS = 800; // 小于这个空闲时间，说明你正在动
const MIN_GAP_MS = 25_000; // 两次抓取之间至少隔这么久
const LOOKBACK_MINUTES = 10; // 每次只看最近 10 分钟
const MAX_CHATS = 2; // 只抓最活跃的 1~2 个会话
const API = 'http://127.0.0.1:3101';

export interface FeishuCaptured {
  inserted: { title: string; date: string; label: string }[];
  confirmed: { title: string; date: string; label: string }[];
  waiting: number;
}

export interface WatcherHandle {
  stop: () => void;
}

type ActivityInfo = { feishu: boolean; idleMs: number };

let running = false;

export const startFeishuWatcher = (
  onCaptured: (result: FeishuCaptured) => void,
): WatcherHandle => {
  if (running) return { stop: () => undefined };
  running = true;

  let sawInput = false;
  let lastPullAt = 0;
  let inFlight = false;
  let stopped = false;
  let prevIdle: number | null = null;

  const pull = async (): Promise<void> => {
    inFlight = true;
    try {
      const response = await fetch(`${API}/api/feishu/pull`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trigger: 'idle',
          lookbackMinutes: LOOKBACK_MINUTES,
          maxChats: MAX_CHATS,
        }),
      });
      if (!response.ok) return;
      const data = (await response.json()) as FeishuCaptured;
      const count = (data.inserted?.length ?? 0) + (data.confirmed?.length ?? 0);
      if (count > 0) {
        logger.info('飞书抓取命中', count);
        onCaptured(data);
      }
    } catch (error) {
      logger.warn('飞书抓取失败', error);
    } finally {
      inFlight = false;
    }
  };

  const tick = async (): Promise<void> => {
    if (stopped || inFlight) return;
    let info: ActivityInfo | null = null;
    try {
      info = await invoke<ActivityInfo>('window_activity');
    } catch {
      return;
    }
    if (!info?.feishu) {
      sawInput = false;
      prevIdle = null;
      return;
    }
    // 空闲时间突然变小 = 你刚刚又动了一下（打字、点表情、滚轮都算）
    if (prevIdle !== null && info.idleMs + 50 < prevIdle) sawInput = true;
    if (info.idleMs < INPUT_ACTIVE_MS) sawInput = true;
    prevIdle = info.idleMs;
    if (info.idleMs < INPUT_ACTIVE_MS) return; // 还在动，先别抢资源
    if (!sawInput || info.idleMs < IDLE_DONE_MS) return;
    if (Date.now() - lastPullAt < MIN_GAP_MS) return;

    sawInput = false;
    lastPullAt = Date.now();
    await pull();
  };

  const timer = window.setInterval(() => {
    void tick();
  }, TICK_MS);

  return {
    stop: () => {
      stopped = true;
      running = false;
      window.clearInterval(timer);
    },
  };
};
