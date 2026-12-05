// dry-run 扫描：只读、不写库。把「会记 / 会等确认」的消息列成报告
// 用法：node server/feishu/scan.js
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  classifyMessage, parseDate, buildTitle, isConfirmEmoji, isConfirmText, normalizeText,
} from './rules.js';

const here = dirname(fileURLToPath(import.meta.url));
const serverDir = join(here, '..');

function readConfig() {
  try {
    return JSON.parse(readFileSync(join(serverDir, 'local-config.json'), 'utf8'));
  } catch {
    throw new Error('缺少 server/local-config.json');
  }
}

const CFG = readConfig().feishu ?? {};
const CLI = CFG.larkCliPath || 'lark-cli';
const MY = CFG.myOpenId || '';
const LOOKBACK_DAYS = Number(CFG.lookbackDays ?? 3);
const MAX_CHATS = Number(CFG.maxChats ?? 30);
const ONLY_CHATS = Array.isArray(CFG.chats) ? CFG.chats.filter(Boolean) : [];

/** lark-cli 输出前面可能带 warning 行，从第一个 { 开始截 */
function runCli(args) {
  let raw = '';
  try {
    raw = execFileSync(CLI, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, windowsHide: true });
  } catch (error) {
    raw = `${error.stdout ?? ''}\n${error.stderr ?? ''}`;
  }
  const idx = raw.indexOf('{');
  if (idx < 0) throw new Error(`lark-cli 无 JSON 输出: ${raw.slice(0, 200)}`);
  const obj = JSON.parse(raw.slice(idx));
  if (!obj.ok) throw new Error(`lark-cli 调用失败: ${JSON.stringify(obj.error ?? obj).slice(0, 300)}`);
  return obj.data;
}

function listChats() {
  const data = runCli([
    'im', '+chat-list',
    '--types=p2p,group',
    '--exclude-muted',
    '--sort=active_time',
    '--page-size=50',
    '--format=json',
  ]);
  let chats = data.chats ?? data.items ?? [];
  if (ONLY_CHATS.length) {
    const wanted = new Set(ONLY_CHATS);
    chats = chats.filter((c) => wanted.has(c.chat_id) || wanted.has(c.name));
  }
  return chats.slice(0, MAX_CHATS);
}

function listMessages(chatId, startISO) {
  const data = runCli([
    'im', '+chat-messages-list',
    `--chat-id=${chatId}`,
    `--start=${startISO}`,
    '--order=asc',
    '--page-size=50',
    '--format=json',
  ]);
  return data.messages ?? [];
}

function main() {
  const startISO = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString();
  const chats = listChats();
  console.log(`扫描 ${chats.length} 个会话（免打扰已排除），回看 ${LOOKBACK_DAYS} 天…\n`);

  const direct = [];
  const pendingConfirmed = [];
  const pendingWaiting = [];
  let msgCount = 0;
  let reactionCount = 0;
  let chatWithMsg = 0;
  const samples = [];
  const myReactions = [];

  for (const chat of chats) {
    let messages = [];
    try {
      messages = listMessages(chat.chat_id, startISO);
    } catch (error) {
      console.log(`跳过 ${chat.name || chat.chat_id}: ${error.message.slice(0, 80)}`);
      continue;
    }
    if (!messages.length) continue;
    chatWithMsg += 1;
    msgCount += messages.length;
    reactionCount += messages.filter((m) => (m.reactions?.details ?? []).length).length;
    for (const msg of messages.slice(-3)) {
      samples.push(`${chat.name || msg.chat_default_name}｜${msg.sender?.name}｜${normalizeText(msg.content ?? '').slice(0, 40)}`);
    }

    const handovers = []; // 本会话待确认的派活消息

    for (const msg of messages) {
      for (const d of msg.reactions?.details ?? []) {
        if (d.operator?.operator_id === MY) {
          myReactions.push(`${d.emoji_type}｜${chat.name || msg.chat_default_name}｜${msg.sender?.name}`);
        }
      }
    }

    for (const msg of messages) {
      const text = normalizeText(msg.content ?? '');
      const senderId = msg.sender?.id ?? '';
      const senderName = msg.sender?.name ?? '未知';
      const mine = MY && senderId === MY;
      const parsed = parseDate(text);

      // 1) 表情确认：别人消息上，我加了 Get 类表情
      const emojiConfirm = (msg.reactions?.details ?? []).some(
        (d) => d.operator?.operator_id === MY && isConfirmEmoji(d.emoji_type),
      );

      const cls = classifyMessage(text, senderId, MY);

      if (cls.kind === 'handover' && parsed) {
        const item = {
          chatName: chat.name || msg.chat_default_name || chat.chat_id,
          chatId: chat.chat_id,
          senderName,
          text,
          date: parsed.date,
          title: buildTitle(text, parsed.matched),
          link: msg.message_app_link ?? '',
          messageId: msg.message_id,
          time: msg.create_time,
          confirmBy: emojiConfirm ? '表情' : '',
        };
        handovers.push(item);
        if (emojiConfirm) pendingConfirmed.push(item);
        else pendingWaiting.push(item);
        continue;
      }

      // 2) 本人发布 / 给你 → 直接记
      if (cls.kind === 'self' && parsed) {
        direct.push({
          chatName: chat.name || msg.chat_default_name || chat.chat_id,
          senderName,
          text,
          date: parsed.date,
          title: buildTitle(text, parsed.matched),
          link: msg.message_app_link ?? '',
          time: msg.create_time,
        });
        continue;
      }

      // 3) 文字确认：我回的「好的 / ok get」
      if (cls.kind === 'confirm' && isConfirmText(text)) {
        for (let i = handovers.length - 1; i >= 0 && i >= handovers.length - 5; i -= 1) {
          const target = handovers[i];
          if (target.confirmBy) continue;
          target.confirmBy = `文字「${text}」`;
          pendingConfirmed.push(target);
          const at = pendingWaiting.indexOf(target);
          if (at >= 0) pendingWaiting.splice(at, 1);
          break;
        }
      }
    }
  }

  const md = [];
  md.push(`# 飞书对话框 dry-run 报告`);
  md.push('');
  md.push(`- 扫描时间：${new Date().toLocaleString('zh-CN')}`);
  md.push(`- 回看窗口：最近 ${LOOKBACK_DAYS} 天；会话数：${chats.length}（已排除免打扰）`);
  md.push(`- 命中：直接记 ${direct.length} 条 / 确认后记 ${pendingConfirmed.length} 条 / 待确认 ${pendingWaiting.length} 条`);
  md.push('');
  const table = (title, rows, withConfirm) => {
    md.push(`## ${title}（${rows.length}）`);
    md.push('');
    if (!rows.length) { md.push('无'); md.push(''); return; }
    md.push(withConfirm
      ? '| 日期 | 标题 | 会话 | 发送人 | 确认方式 | 原话 |'
      : '| 日期 | 标题 | 会话 | 发送人 | 原话 |');
    md.push(withConfirm ? '|---|---|---|---|---|---|' : '|---|---|---|---|---|');
    for (const r of rows) {
      const cell = (s) => String(s ?? '').replace(/\|/g, '\\|').slice(0, 60);
      md.push(withConfirm
        ? `| ${r.date} | ${cell(r.title)} | ${cell(r.chatName)} | ${cell(r.senderName)} | ${cell(r.confirmBy || '—')} | ${cell(r.text)} |`
        : `| ${r.date} | ${cell(r.title)} | ${cell(r.chatName)} | ${cell(r.senderName)} | ${cell(r.text)} |`);
    }
    md.push('');
  };
  table('确认后记（已确认）', pendingConfirmed, true);
  table('直接记（本人发布 / 给你）', direct, false);
  table('待确认（还没回 ok 的）', pendingWaiting, true);

  const out = join(serverDir, '..', 'dry-run-结果.md');
  writeFileSync(out, md.join('\n'), 'utf8');
  console.log(`有消息的会话 ${chatWithMsg} 个，共 ${msgCount} 条，带表情 ${reactionCount} 条`);
  if (samples.length) {
    console.log('\n最近消息抽样（确认取数链路正常）：');
    samples.slice(-6).forEach((s) => console.log('  ' + s));
  }
  console.log(`\n我本人加的表情：${myReactions.length} 条`);
  myReactions.slice(0, 6).forEach((s) => console.log('  ' + s));
  console.log(`\n直接记 ${direct.length} / 已确认 ${pendingConfirmed.length} / 待确认 ${pendingWaiting.length}`);
  console.log(`报告：${out}`);
}

main();
