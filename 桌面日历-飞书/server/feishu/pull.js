// 一次「拉取 → 解析 → 落库」：被 /api/feishu/pull 调用
// 只读飞书，写本地 PG；同一条消息、同一件事都不会重复进日历
import {
  classifyMessage, parseDate, buildTitle, isConfirmEmoji, isConfirmText,
  cleanText, fingerprint, isSameThing, buildSourceLabel,
} from './rules.js';
import { feishuConfig, listChats, listMessages } from './cli.js';

const LOOKBACK_MINUTES = 30; // 每次只看最近半小时，触发式调用足够

export async function pullFeishu(pool, options = {}) {
  const cfg = feishuConfig();
  if (!cfg.enabled) return { ok: false, reason: '飞书监控已关闭（feishu.enabled=false）' };
  if (!cfg.myOpenId) return { ok: false, reason: '缺少 feishu.myOpenId' };

  const userId = options.userId ?? 'local';
  const lookback = Number(options.lookbackMinutes ?? LOOKBACK_MINUTES);
  const startISO = new Date(Date.now() - lookback * 60000).toISOString();

  const t0 = Date.now();
  const chats = listChats({
    ...cfg,
    maxChats: Math.max(1, Number(options.maxChats ?? cfg.maxChats)),
  });
  const listMs = Date.now() - t0;
  const summary = {
    ok: true,
    trigger: options.trigger ?? 'manual',
    inserted: [],
    confirmed: [],
    waiting: 0,
    chats: 0,
    messages: 0,
    failedChats: [],
  };

  for (const chat of chats) {
    let messages = [];
    try {
      messages = listMessages(cfg, chat.chat_id, startISO);
    } catch (error) {
      summary.failedChats.push(`${chat.name || chat.chat_id}: ${String(error.message).slice(0, 60)}`);
      continue;
    }
    if (!messages.length) continue;
    summary.chats += 1;
    summary.messages += messages.length;

    const chatName = chat.name || messages[0]?.chat_default_name || chat.chat_id;
    const isP2p = chat.chat_mode === 'p2p';
    const handovers = [];

    for (const msg of messages) {
      const senderId = msg.sender?.id ?? '';
      const senderName = msg.sender?.name ?? '';
      const mine = senderId === cfg.myOpenId;
      const text = cleanText(msg.content ?? '');
      if (!text) continue;

      const parsed = parseDate(text);
      const cls = classifyMessage(msg.content ?? '', senderId, cfg.myOpenId);
      const emojiConfirm = (msg.reactions?.details ?? []).some(
        (d) => d.operator?.operator_id === cfg.myOpenId && isConfirmEmoji(d.emoji_type),
      );

      const base = {
        userId,
        chatId: chat.chat_id,
        chatName,
        senderName,
        messageId: msg.message_id,
        text,
        date: parsed?.date ?? null,
        title: parsed ? buildTitle(text, parsed.matched) : '',
        link: msg.message_app_link ?? '',
        fingerprint: fingerprint(text),
        mine,
      };

      // 别人派活 → 先挂起，等确认
      // 弱词（交付/上线/验收…）满屏都是群公告，要么私聊、要么点了「我」，而且得是短句才收
      const directed = (isP2p || text.includes('我') || text.includes('胡淋')) && text.length <= 120;
      if (cls.kind === 'handover' && cls.strength === 'medium' && !directed) continue;

      if (cls.kind === 'handover' && base.date) {
        handovers.push(base);
        const isNew = await upsertPending(pool, base);
        if (isNew) summary.waiting += 1;
        if (emojiConfirm) {
          const done = await confirmPending(pool, base, '表情 Get');
          if (done) summary.confirmed.push(done);
        }
        continue;
      }

      // 我说「发布 / 发版…」→ 直接记
      if (cls.kind === 'self' && base.date) {
        const done = await insertEvent(pool, base);
        if (done) summary.inserted.push(done);
        continue;
      }

      // 我回「好的 / ok get」→ 兑现前面最近的派活
      if (cls.kind === 'confirm' && isConfirmText(text)) {
        let done = null;
        for (let i = handovers.length - 1; i >= 0 && i >= handovers.length - 5; i -= 1) {
          done = await confirmPending(pool, handovers[i], `文字「${text}」`);
          if (done) break;
        }
        // 派活在更早的窗口里（比如半小时前派的、现在才回 ok）→ 去待确认表里捞
        if (!done) done = await confirmLatestPending(pool, userId, chat.chat_id, `文字「${text}」`);
        if (done) summary.confirmed.push(done);
      }
    }
  }

  // 7 天没被确认的派活作废
  await pool.query(
    `UPDATE feishu_pending SET status = 'expired'
      WHERE user_id = $1 AND status = 'waiting' AND created_at < now() - interval '7 days'`,
    [userId],
  );

  summary.timing = { chats: listMs, total: Date.now() - t0 };
  return summary;
}

async function upsertPending(pool, item) {
  const { rowCount } = await pool.query(
    `INSERT INTO feishu_pending
       (user_id, chat_id, chat_name, sender_name, message_id, text, event_date, title, link, fingerprint)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
     ON CONFLICT (message_id) DO NOTHING`,
    [item.userId, item.chatId, item.chatName, item.senderName, item.messageId,
      item.text, item.date, item.title, item.link, item.fingerprint],
  );
  return rowCount > 0;
}

async function confirmPending(pool, item, how) {
  const { rows } = await pool.query(
    `UPDATE feishu_pending SET status = 'confirmed', confirmed_at = now(), confirmed_by = $3
      WHERE message_id = $1 AND user_id = $2 AND status = 'waiting'
      RETURNING id`,
    [item.messageId, item.userId, how],
  );
  // 待确认表里没有（窗口错开／首次启用）也照记，别因为状态机漏掉一件事
  return insertEvent(pool, { ...item, pendingId: rows[0]?.id ?? null });
}

/**
 * 我回了 ok，但派活那句在更早的抓取窗口里 —— 从待确认表里捞这个会话最近的一条把它兑现
 */
async function confirmLatestPending(pool, userId, chatId, how) {
  const { rows } = await pool.query(
    `SELECT message_id, chat_id, chat_name, sender_name, text,
            to_char(event_date, 'YYYY-MM-DD') AS event_date, title, link, fingerprint
       FROM feishu_pending
      WHERE user_id = $1 AND chat_id = $2 AND status = 'waiting'
        AND created_at > now() - interval '2 days'
      ORDER BY created_at DESC
      LIMIT 1`,
    [userId, chatId],
  );
  const row = rows[0];
  if (!row) return null;
  await pool.query(
    `UPDATE feishu_pending
        SET status = 'confirmed', confirmed_at = now(), confirmed_by = $2
      WHERE user_id = $1 AND message_id = $3`,
    [userId, how, row.message_id],
  );
  return insertEvent(pool, {
    userId,
    chatId: row.chat_id,
    chatName: row.chat_name,
    senderName: row.sender_name,
    messageId: row.message_id,
    text: row.text,
    date: row.event_date,
    title: row.title,
    link: row.link,
    fingerprint: row.fingerprint,
    mine: false,
  });
}

/**
 * 写一条日程：三层去重
 * 1) 同 message_id  2) 同日期 + 事项指纹像  3) 已有日程同日期同事项
 */
async function insertEvent(pool, item) {
  const dupMsg = await pool.query(
    'SELECT id FROM calendar_events WHERE feishu_message_id = $1 LIMIT 1',
    [item.messageId],
  );
  if (dupMsg.rowCount) return null;

  const { rows: sameDay } = await pool.query(
    `SELECT id, title, fingerprint, content FROM calendar_events
      WHERE user_id = $1 AND event_date = $2`,
    [item.userId, item.date],
  );

  const duplicate = sameDay.find((row) => isSameThing(
    { date: item.date, text: item.text, fingerprint: item.fingerprint },
    { date: item.date, text: row.title, fingerprint: row.fingerprint },
  ));

  const label = buildSourceLabel(item.chatName, item.senderName, !!item.mine);

  if (duplicate) {
    const note = `也在「${item.chatName}」提过`;
    if (!String(duplicate.content ?? '').includes(note)) {
      await pool.query(
        `UPDATE calendar_events
            SET content = CASE
                  WHEN content IS NULL OR content = '' THEN $2
                  ELSE left(content, 200) || '；' || $2
                END,
                updated_at = now()
          WHERE id = $1`,
        [duplicate.id, note],
      );
    }
    return null;
  }

  const { rows } = await pool.query(
    `INSERT INTO calendar_events
       (user_id, title, content, event_date, source, feishu_message_id, feishu_chat_id,
        feishu_chat_name, feishu_sender, feishu_link, fingerprint)
     VALUES ($1,$2,$3,$4,'feishu',$5,$6,$7,$8,$9,$10)
     RETURNING id, title, to_char(event_date,'YYYY-MM-DD') AS event_date`,
    [
      item.userId,
      item.title,
      label,
      item.date,
      item.messageId,
      item.chatId,
      item.chatName,
      item.senderName,
      item.link,
      item.fingerprint,
    ],
  );
  if (!rows.length) return null;
  return { id: rows[0].id, title: rows[0].title, date: rows[0].event_date, label };
}
