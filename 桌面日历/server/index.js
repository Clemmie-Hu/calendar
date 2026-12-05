import express from 'express';
import cors from 'cors';
import pg from 'pg';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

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
  database: process.env.PGDATABASE ?? LOCAL.pgDatabase ?? 'desktop_calendar',
  user: process.env.PGUSER ?? LOCAL.pgUser ?? 'calendar_app',
  password: process.env.PGPASSWORD ?? LOCAL.pgPassword ?? '',
  appPort: Number(process.env.PORT ?? 3100),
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
`;

const SELECT_FIELDS = `
  id, title, content, image_url,
  to_char(event_date, 'YYYY-MM-DD') AS event_date,
  done, notified_days,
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
