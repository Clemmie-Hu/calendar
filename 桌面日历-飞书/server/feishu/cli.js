// lark-cli 的最小封装：只读、同步调用、把 warning 行剥掉再解析 JSON
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const serverDir = join(here, '..');

export function readLocalConfig() {
  try {
    return JSON.parse(readFileSync(join(serverDir, 'local-config.json'), 'utf8'));
  } catch {
    return {};
  }
}

export function feishuConfig() {
  const cfg = readLocalConfig().feishu ?? {};
  return {
    enabled: cfg.enabled !== false,
    cli: cfg.larkCliPath || 'lark-cli',
    myOpenId: cfg.myOpenId || '',
    lookbackDays: Number(cfg.lookbackDays ?? 1),
    maxChats: Number(cfg.maxChats ?? 2),
    chats: Array.isArray(cfg.chats) ? cfg.chats.filter(Boolean) : [],
  };
}

function runCli(cli, args) {
  let raw = '';
  try {
    raw = execFileSync(cli, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, windowsHide: true });
  } catch (error) {
    raw = `${error.stdout ?? ''}\n${error.stderr ?? ''}`;
  }
  const idx = raw.indexOf('{');
  if (idx < 0) throw new Error(`lark-cli 无输出：${raw.slice(0, 160)}`);
  const obj = JSON.parse(raw.slice(idx));
  if (!obj.ok) throw new Error(`lark-cli 失败：${JSON.stringify(obj.error ?? obj).slice(0, 200)}`);
  return obj.data;
}

/** 最近活跃的会话（免打扰已排除） */
export function listChats(cfg) {
  const data = runCli(cfg.cli, [
    'im', '+chat-list',
    '--types=p2p,group',
    '--exclude-muted',
    '--sort=active_time',
    `--page-size=${Math.min(100, Math.max(20, cfg.maxChats * 5))}`,
    '--format=json',
  ]);
  let chats = data.chats ?? data.items ?? [];
  if (cfg.chats.length) {
    const wanted = new Set(cfg.chats);
    chats = chats.filter((c) => wanted.has(c.chat_id) || wanted.has(c.name));
  }
  return chats.slice(0, cfg.maxChats);
}

/** 某个会话在 startISO 之后的消息（含表情） */
export function listMessages(cfg, chatId, startISO) {
  const data = runCli(cfg.cli, [
    'im', '+chat-messages-list',
    `--chat-id=${chatId}`,
    `--start=${startISO}`,
    '--order=asc',
    '--page-size=50',
    '--format=json',
  ]);
  return data.messages ?? [];
}
