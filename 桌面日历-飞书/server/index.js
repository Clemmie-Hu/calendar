import express from 'express';
import cors from 'cors';
import pg from 'pg';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { pullFeishu } from './feishu/pull.js';

const { Pool } = pg;

// 本机数据库密码等敏感配置放 server/local-config.json（已在 .gitignore 里，不入库）
function readLocalConfig() {
  try {
    const here = dirname(fileURLToPath(import.meta.url));
    return JSON.parse(readFileSync(join(here, 'local-config.json'), 'utf8'));
  } catch {
    return {};
  }
}

const LOCAL = readLocalConfig();

const CONFIG = {
  host: process.env.PGHOST ?? LOCAL.pgHost ?? '127.0.0.1',
  port: Number(process.env.PGPORT ?? LOCAL.pgPort ?? 5432),
  database: process.env.PGDATABASE ?? LOCAL.pgDatabase ?? 'desktop_calendar_feishu',
  user: process.env.PGUSER ?? LOCAL.pgUser ?? 'calendar_app',
  password: process.env.PGPASSWORD ?? LOCAL.pgPassword ?? '',
  appPort: Number(process.env.PORT ?? LOCAL.appPort ?? 3101),
  userId: process.env.CALENDAR_USER ?? 'local',
};

const pool = new Pool({
  host: CONFIG.host,
  port: CONFIG.port,
  database: CONFIG.database,
  user: CONFIG.user,
  password: CONFIG.password,
  max: 5,
});

const SCHEMA = `
CREATE TABLE IF NOT EXISTS calendar_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL DEFAULT 'local',
  title varchar(200) NOT NULL,
  content varchar(300),
  image_url text,
  event_date date NOT NULL,
  done boolean NOT NULL DEFAULT false,
  notified_days jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_calendar_events_date
  ON calendar_events (user_id, event_date);

-- 飞书来源相关字段（老库直接 ALTER 补上）
ALTER TABLE calendar_events ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'local';
ALTER TABLE calendar_events ADD COLUMN IF NOT EXISTS feishu_message_id text;
ALTER TABLE calendar_events ADD COLUMN IF NOT EXISTS feishu_chat_id text;
ALTER TABLE calendar_events ADD COLUMN IF NOT EXISTS feishu_chat_name text;
ALTER TABLE calendar_events ADD COLUMN IF NOT EXISTS feishu_sender text;
ALTER TABLE calendar_events ADD COLUMN IF NOT EXISTS feishu_link text;
ALTER TABLE calendar_events ADD COLUMN IF NOT EXISTS fingerprint text;

-- 同一条飞书消息只入一次
CREATE UNIQUE INDEX IF NOT EXISTS uq_calendar_events_feishu_msg
  ON calendar_events (feishu_message_id)
  WHERE feishu_message_id IS NOT NULL;

-- 待确认队列：别人派活、你还没回 ok 的先放这里
CREATE TABLE IF NOT EXISTS feishu_pending (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL DEFAULT 'local',
  chat_id text NOT NULL,
  chat_name text,
  sender_name text,
  message_id text NOT NULL,
  text text,
  event_date date NOT NULL,
  title varchar(200),
  link text,
  fingerprint text,
  status text NOT NULL DEFAULT 'waiting',
  confirmed_by text,
  confirmed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_feishu_pending_msg ON feishu_pending (message_id);
CREATE INDEX IF NOT EXISTS idx_feishu_pending_status ON feishu_pending (user_id, status);

-- 日期背景：给某一天上个底色，之后每月同一天号自动续色并逐月变淡
CREATE TABLE IF NOT EXISTS calendar_day_styles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL DEFAULT 'local',
  style_date date NOT NULL,
  color text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, style_date)
);
CREATE INDEX IF NOT EXISTS idx_calendar_day_styles_date
  ON calendar_day_styles (user_id, style_date);
`;

const SELECT_FIELDS = `
  id, title, content, image_url,
  to_char(event_date, 'YYYY-MM-DD') AS event_date,
  done, notified_days,
  source, feishu_chat_name, feishu_sender, feishu_link, feishu_message_id,
  to_char(created_at AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD"T"HH24:MI:SS') AS created_at,
  to_char(updated_at AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD"T"HH24:MI:SS') AS updated_at
`;

const toEvent = (row) => ({
  id: row.id,
  title: row.title,
  content: row.content,
  imageUrl: row.image_url,
  eventDate: row.event_date,
  done: row.done,
  notifiedDays: Array.isArray(row.notified_days) ? row.notified_days : [],
  source: row.source ?? 'local',
  feishuChatName: row.feishu_chat_name ?? null,
  feishuSender: row.feishu_sender ?? null,
  feishuLink: row.feishu_link ?? null,
  feishuMessageId: row.feishu_message_id ?? null,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const fail = (res, status, code, message) =>
  res.status(status).json({ error: { code, message } });

const pad = (value) => String(value).padStart(2, '0');

const monthBounds = (year, month) => {
  const days = new Date(year, month, 0).getDate();
  return {
    start: `${year}-${pad(month)}-01`,
    end: `${year}-${pad(month)}-${pad(days)}`,
  };
};

const app = express();
app.use(cors());
app.use(express.json({ limit: '8mb' }));

app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ ok: true });
  } catch (error) {
    res.status(500).json({ ok: false, message: String(error?.message ?? error) });
  }
});

app.get('/api/calendar/events', async (req, res) => {
  const year = Number(req.query.year);
  const month = Number(req.query.month);
  const scope = String(req.query.scope ?? 'all');
  if (!year || !month) return fail(res, 400, 'INVALID_QUERY', 'year/month 必填');

  const { start, end } = monthBounds(year, month);
  const scopeSql =
    scope === 'done' ? 'AND done = true' : scope === 'undone' ? 'AND done = false' : '';

  try {
    const { rows } = await pool.query(
      `SELECT ${SELECT_FIELDS} FROM calendar_events
        WHERE user_id = $1 AND event_date BETWEEN $2 AND $3 ${scopeSql}
        ORDER BY event_date ASC, done ASC, created_at ASC`,
      [CONFIG.userId, start, end],
    );
    res.json({ items: rows.map(toEvent) });
  } catch (error) {
    console.error('[events] 查询失败', error);
    fail(res, 500, 'QUERY_FAILED', '读取日程失败');
  }
});

app.get('/api/calendar/pending-summary', async (_req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT COUNT(*)::int AS count FROM calendar_events WHERE user_id = $1 AND done = false',
      [CONFIG.userId],
    );
    res.json({ count: rows[0]?.count ?? 0 });
  } catch (error) {
    console.error('[pending] 查询失败', error);
    fail(res, 500, 'QUERY_FAILED', '读取未完成数量失败');
  }
});

const DAY_STYLE_COLORS = [
  'red',
  'orange',
  'amber',
  'green',
  'teal',
  'blue',
  'violet',
  'gray',
];

const DAY_STYLE_FIELDS = `
  id,
  to_char(style_date, 'YYYY-MM-DD') AS style_date,
  color,
  to_char(created_at AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD"T"HH24:MI:SS') AS created_at
`;

const toDayStyle = (row) => ({
  id: row.id,
  styleDate: row.style_date,
  color: row.color,
  createdAt: row.created_at,
});

// 日期背景全量返回：数据量是个位数，前端按月投影衰减，不必按月份过滤
app.get('/api/calendar/day-styles', async (_req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT ${DAY_STYLE_FIELDS} FROM calendar_day_styles
        WHERE user_id = $1 ORDER BY style_date ASC`,
      [CONFIG.userId],
    );
    res.json({ items: rows.map(toDayStyle) });
  } catch (error) {
    console.error('[day-styles] 查询失败', error);
    fail(res, 500, 'QUERY_FAILED', '读取日期背景失败');
  }
});

app.put('/api/calendar/day-styles', async (req, res) => {
  const date = String(req.body?.date ?? '');
  const color = String(req.body?.color ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date))
    return fail(res, 400, 'INVALID_DATE', '日期格式应为 YYYY-MM-DD');
  if (!DAY_STYLE_COLORS.includes(color))
    return fail(res, 400, 'INVALID_COLOR', '不支持的颜色');

  try {
    const { rows } = await pool.query(
      `INSERT INTO calendar_day_styles (user_id, style_date, color)
       VALUES ($1, $2, $3)
       ON CONFLICT (user_id, style_date)
       DO UPDATE SET color = EXCLUDED.color, updated_at = now()
       RETURNING ${DAY_STYLE_FIELDS}`,
      [CONFIG.userId, date, color],
    );
    res.json(toDayStyle(rows[0]));
  } catch (error) {
    console.error('[day-styles] 写入失败', error);
    fail(res, 500, 'SAVE_FAILED', '保存日期背景失败');
  }
});

app.delete('/api/calendar/day-styles/:date', async (req, res) => {
  const date = String(req.params.date ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date))
    return fail(res, 400, 'INVALID_DATE', '日期格式应为 YYYY-MM-DD');
  try {
    await pool.query(
      'DELETE FROM calendar_day_styles WHERE user_id = $1 AND style_date = $2',
      [CONFIG.userId, date],
    );
    res.json({ success: true });
  } catch (error) {
    console.error('[day-styles] 删除失败', error);
    fail(res, 500, 'DELETE_FAILED', '清除日期背景失败');
  }
});

// 触发式抓取：前端检测到「飞书在前台 + 停手 2.5 秒」时调这里
app.post('/api/feishu/pull', async (req, res) => {
  const trigger = String(req.body?.trigger ?? 'idle');
  const lookbackMinutes = Number(req.body?.lookbackMinutes ?? 30);
  try {
    const summary = await pullFeishu(pool, {
      trigger,
      lookbackMinutes,
      maxChats: req.body?.maxChats,
      userId: CONFIG.userId,
    });
    res.json(summary);
  } catch (error) {
    console.error('[feishu] 抓取失败', error);
    fail(res, 500, 'PULL_FAILED', String(error?.message ?? error));
  }
});

app.get('/api/feishu/status', async (_req, res) => {
  try {
    const pending = await pool.query(
      "SELECT COUNT(*)::int AS count FROM feishu_pending WHERE user_id = $1 AND status = 'waiting'",
      [CONFIG.userId],
    );
    const total = await pool.query(
      "SELECT COUNT(*)::int AS count FROM calendar_events WHERE user_id = $1 AND source = 'feishu'",
      [CONFIG.userId],
    );
    res.json({ ok: true, waiting: pending.rows[0]?.count ?? 0, feishuEvents: total.rows[0]?.count ?? 0 });
  } catch (error) {
    fail(res, 500, 'QUERY_FAILED', String(error?.message ?? error));
  }
});

app.post('/api/calendar/events', async (req, res) => {
  const { title, content, imageUrl, eventDate } = req.body ?? {};
  const trimmed = typeof title === 'string' ? title.trim() : '';
  if (!trimmed) return fail(res, 400, 'INVALID_TITLE', '请填写日程标题');
  if (trimmed.length > 200) return fail(res, 400, 'INVALID_TITLE', '标题最多 200 字');
  if (typeof content === 'string' && content.length > 300)
    return fail(res, 400, 'INVALID_CONTENT', '内容最多 300 字');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(eventDate)))
    return fail(res, 400, 'INVALID_DATE', '日期格式应为 YYYY-MM-DD');

  try {
    const { rows } = await pool.query(
      `INSERT INTO calendar_events (user_id, title, content, image_url, event_date)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING ${SELECT_FIELDS}`,
      [CONFIG.userId, trimmed, content || null, imageUrl || null, eventDate],
    );
    res.status(201).json(toEvent(rows[0]));
  } catch (error) {
    console.error('[create] 写入失败', error);
    fail(res, 500, 'CREATE_FAILED', '保存日程失败');
  }
});

app.patch('/api/calendar/events/:id', async (req, res) => {
  const { id } = req.params;
  const patch = req.body ?? {};
  const sets = [];
  const values = [];

  const push = (column, value) => {
    values.push(value);
    sets.push(`${column} = $${values.length}`);
  };

  if (patch.title !== undefined) {
    const trimmed = String(patch.title).trim();
    if (!trimmed) return fail(res, 400, 'INVALID_TITLE', '标题不能为空');
    push('title', trimmed);
  }
  if (patch.content !== undefined) push('content', patch.content || null);
  if (patch.imageUrl !== undefined) push('image_url', patch.imageUrl || null);
  if (patch.eventDate !== undefined) push('event_date', patch.eventDate);
  if (patch.done !== undefined) {
    push('done', Boolean(patch.done));
    if (!patch.done) push('notified_days', JSON.stringify([]));
  }

  if (sets.length === 0) return fail(res, 400, 'EMPTY_PATCH', '没有需要更新的字段');

  values.push(id, CONFIG.userId);
  try {
    const { rows } = await pool.query(
      `UPDATE calendar_events SET ${sets.join(', ')}, updated_at = now()
        WHERE id = $${values.length - 1} AND user_id = $${values.length}
        RETURNING ${SELECT_FIELDS}`,
      values,
    );
    if (rows.length === 0) return fail(res, 404, 'NOT_FOUND', '日程不存在或已被删除');
    res.json(toEvent(rows[0]));
  } catch (error) {
    console.error('[update] 更新失败', error);
    fail(res, 500, 'UPDATE_FAILED', '更新日程失败');
  }
});

app.delete('/api/calendar/events/:id', async (req, res) => {
  try {
    const result = await pool.query(
      'DELETE FROM calendar_events WHERE id = $1 AND user_id = $2',
      [req.params.id, CONFIG.userId],
    );
    if (result.rowCount === 0) return fail(res, 404, 'NOT_FOUND', '日程不存在或已被删除');
    res.json({ success: true });
  } catch (error) {
    console.error('[delete] 删除失败', error);
    fail(res, 500, 'DELETE_FAILED', '删除日程失败');
  }
});

const start = async () => {
  try {
    await pool.query(SCHEMA);
    console.log('[桌面日历] 数据表就绪');
  } catch (error) {
    console.error('[桌面日历] 初始化数据库失败', error);
    process.exitCode = 1;
    return;
  }
  app.listen(CONFIG.appPort, '127.0.0.1', () => {
    console.log(
      `[桌面日历] 本地接口已启动 http://127.0.0.1:${CONFIG.appPort}（库 ${CONFIG.database}）`,
    );
  });
};

void start();
