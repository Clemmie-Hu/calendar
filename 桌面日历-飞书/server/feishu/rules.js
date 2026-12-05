// 飞书消息 → 日程 的判定规则（纯函数，方便单测）
// 三类触发：别人派活（需确认）、本人发布（直接记）、本人转交（直接记）

// ---- 别人说的：派活 / 交付 / 上线（都要你确认才落库，所以可以放宽） ----
// 强词：明确指向「这件事到我头上」
export const HANDOVER_STRONG = [
  '交给我', '交给我做', '交给我吧', '我来做', '我处理', '我跟进', '我对接', '我跟',
  '给我', '发我', '传我', '发给我', '传给我', '给到我', '给我一份', '给我一下',
  '我来跟', '我负责', '我来负责',
];
// 中词：动作本身成立，但方向可能不指向你，靠「确认」兜底
export const HANDOVER_MEDIUM = [
  '交付', '提交', '上线', '上生产', '投产', '出件', '交件', '验收', '发出',
];

// ---- 本人说的：发布 / 发版（直接落库，所以只收强词） ----
export const SELF_STRONG = [
  '发布', '发版', '上线', '上线发布', '上线运行', '投运', '出包', '出版本',
  '推生产', '交付', '提交', '上生产',
];

// 「确认」——文字（你说这些，才把别人那条派活兑现成日程）
export const CONFIRM_TEXTS = [
  '好的', '好', '好嘞', '好滴', '好嗒', '可以', '行', '中', '收到', '没问题', '没问题吧',
  'ok', 'okay', 'okk', 'okey', 'ok get', 'okget', 'okay get', 'ok啦', 'okay啦',
];

// 「确认」——表情（飞书 emoji_type 的英文 key）
export const CONFIRM_EMOJIS = ['Get', 'OK', 'THUMBSUP', 'DONE', 'CheckMark', 'Yes', '666'];

const WEEKDAY_MAP = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 7, 天: 7, 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7 };

/** 全角转半角、去掉 @某人、压缩空白 */
export function normalizeText(raw) {
  if (!raw) return '';
  let text = String(raw);
  text = text.replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0));
  text = text.replace(/\u3000/g, ' ');
  text = text.replace(/@_user_\d+/g, ' ').replace(/@_all/g, ' ');
  text = text.replace(/\s+/g, ' ').trim();
  return text;
}

const pad2 = (n) => String(n).padStart(2, '0');
const fmt = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const dayDiff = (a, b) => Math.round((startOfDay(a) - startOfDay(b)) / 86400000);

/** 无年份的日期：算出来比今天早 1 天以上，就当说明年 */
function withYearGuard(month, day, base) {
  const year = base.getFullYear();
  const candidate = new Date(year, month - 1, day);
  if (dayDiff(candidate, base) < -1) candidate.setFullYear(year + 1);
  if (Number.isNaN(candidate.getTime())) return null;
  if (candidate.getMonth() !== month - 1) return null; // 2月30日这种
  return candidate;
}

/** 去掉图片/卡片/文件/链接这些占位符，只留人话 */
export function cleanText(raw) {
  let text = normalizeText(raw);
  text = text.replace(/!\[[^\]]*\]\([^)]*\)/g, ' ');
  text = text.replace(/\[(Image|Invalid)[^\]]*\]/g, ' ');
  text = text.replace(/<[^>]*>/g, ' ');
  text = text.replace(/https?:\/\/\S+/g, ' ');
  text = text.replace(/\s+/g, ' ').trim();
  return text;
}

/**
 * 从一句话里解析日期
 * @returns {{date:string, matched:string, index:number} | null}
 */
export function parseDate(rawText, base = new Date()) {
  const text = cleanText(rawText);
  if (!text) return null;

  // 2026年12月8日 / 2026-12-8 / 2026.12.8
  let m = text.match(/(\d{4})\s*[年\-\/.]\s*(\d{1,2})\s*[月\-\/.]\s*(\d{1,2})\s*[日号]?/);
  if (m) {
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    if (!Number.isNaN(d.getTime()) && d.getMonth() === Number(m[2]) - 1) {
      return { date: fmt(d), matched: m[0], index: m.index };
    }
  }

  // 12月8日 / 12月8号
  m = text.match(/(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]/);
  if (m) {
    const d = withYearGuard(Number(m[1]), Number(m[2]), base);
    if (d) return { date: fmt(d), matched: m[0], index: m.index };
  }

  // 12/8、12-8、12.14（前后不能再接数字，避免把 2026-12-08 的尾巴再匹配一次）
  m = text.match(/(?:^|[^\d])(\d{1,2})\s*[\/\-.]\s*(\d{1,2})(?!\d)/);
  if (m) {
    const d = withYearGuard(Number(m[1]), Number(m[2]), base);
    if (d) return { date: fmt(d), matched: m[0].replace(/^[^\d]/, ''), index: m.index };
  }

  // 今天 / 明天 / 后天 / 大后天
  const relative = [['大后天', 3], ['后天', 2], ['明天', 1], ['明日', 1], ['今天', 0], ['今日', 0]];
  for (const [word, offset] of relative) {
    const idx = text.indexOf(word);
    if (idx >= 0) {
      const d = startOfDay(base);
      d.setDate(d.getDate() + offset);
      return { date: fmt(d), matched: word, index: idx };
    }
  }

  // 月底
  m = text.match(/月底|月末/);
  if (m) {
    const d = new Date(base.getFullYear(), base.getMonth() + 1, 0);
    return { date: fmt(d), matched: m[0], index: m.index };
  }

  // 本周五 / 这周五 / 下周五 / 周五 / 星期五
  m = text.match(/(本|这|下)?\s*(?:周|星期)\s*([一二三四五六日天1-7])/);
  if (m) {
    const target = WEEKDAY_MAP[m[2]];
    const today = startOfDay(base);
    const todayDow = today.getDay() === 0 ? 7 : today.getDay();
    const monday = new Date(today);
    monday.setDate(monday.getDate() - (todayDow - 1));
    const prefix = m[1];
    let d;
    if (prefix === '下') {
      d = new Date(monday);
      d.setDate(d.getDate() + 7 + (target - 1));
    } else if (prefix === '本' || prefix === '这') {
      d = new Date(monday);
      d.setDate(d.getDate() + (target - 1));
      if (dayDiff(d, today) < 0) d.setDate(d.getDate() + 7);
    } else {
      d = new Date(today);
      let delta = target - todayDow;
      if (delta < 0) delta += 7;
      d.setDate(d.getDate() + delta);
    }
    return { date: fmt(d), matched: m[0].trim(), index: m.index };
  }

  return null;
}

const hasAny = (text, words) => words.some((w) => text.toLowerCase().includes(w.toLowerCase()));

/** 判断这条消息属于哪一类（confirm 只用于「我」发的文字） */
export function classifyMessage(rawText, senderId, myOpenId) {
  const text = cleanText(rawText);
  if (!text) return { kind: null, text };
  const mine = !!myOpenId && senderId === myOpenId;

  if (!mine) {
    // 「给」「给一下」这类单独出现太泛（“给大家发个通知”），只认带方向的写法
    if (hasAny(text, HANDOVER_STRONG)) return { kind: 'handover', strength: 'strong', text };
    if (text.includes('给我') || text.includes('给到')) return { kind: 'handover', strength: 'strong', text };
    if (hasAny(text, HANDOVER_MEDIUM)) return { kind: 'handover', strength: 'medium', text };
    return { kind: null, text };
  }

  // 本人的「发布 / 发版」这类，直接记
  if (hasAny(text, SELF_STRONG)) return { kind: 'self', text };
  // 本人的「好的 / 可以 / ok」只是确认动作，本身不是一件事，必须挂在别人那条派活上
  if (isConfirmText(text)) return { kind: 'confirm', text };
  return { kind: null, text };
}

/** 整句是否就是一句确认（避免「好的，我今天发你」这种长句误判） */
export function isConfirmText(text) {
  const t = normalizeText(text).toLowerCase().replace(/[!！。.,，~～、\s]/g, '');
  if (!t || t.length > 8) return false;
  return CONFIRM_TEXTS.some((word) => {
    const w = word.toLowerCase().replace(/\s/g, '');
    return t === w || t === `${w}的` || t === `${w}呀` || t === `${w}哈` || t === `${w}啊`;
  });
}

export function isConfirmEmoji(emojiType) {
  if (!emojiType) return false;
  return CONFIRM_EMOJIS.some((e) => e.toLowerCase() === String(emojiType).toLowerCase());
}

/** 标题：去掉日期片段后的剩余内容；剩下的没信息量就用原文 */
export function buildTitle(text, matchedDate, fallback = '') {
  let title = cleanText(text);
  if (matchedDate) title = title.replace(matchedDate, ' ');
  title = title.replace(/^[\s，,、:：\-—]+/, '').replace(/[\s，,、:：\-—]+$/, '');
  title = title.replace(/\s+/g, ' ').trim();
  if (title.length < 2) title = cleanText(text);
  if (title.length > 40) title = `${title.slice(0, 40)}…`;
  return title || fallback || '飞书日程';
}

/** 从一堆候选人里挑「最近一条对方发的、含日期的派活消息」 */
export function pickLatestHandover(candidates, maxLookback = 5) {
  const slice = candidates.slice(-maxLookback);
  for (let i = slice.length - 1; i >= 0; i -= 1) {
    if (slice[i].kind === 'handover' && slice[i].date) return slice[i];
  }
  return null;
}

// ---------- 一件事只记一条：事项指纹 ----------

const ALL_ACTION_WORDS = [...HANDOVER_STRONG, ...HANDOVER_MEDIUM, ...SELF_STRONG, ...CONFIRM_TEXTS]
  .sort((a, b) => b.length - a.length); // 长的先去掉，避免「交给我」被「给」切碎

/** 抹掉日期、动作词、标点、@、图片占位，只留「这件事本身」的字 */
export function fingerprint(rawText) {
  let text = cleanText(rawText);
  text = text.replace(/\d{4}\s*[年\-\/.]\s*\d{1,2}\s*[月\-\/.]\s*\d{1,2}\s*[日号]?/g, '');
  text = text.replace(/\d{1,2}\s*月\s*\d{1,2}\s*[日号]/g, '');
  text = text.replace(/(?:^|[^\d])\d{1,2}\s*[\/\-.]\s*\d{1,2}(?!\d)/g, '');
  text = text.replace(/(?:本|这|下)?\s*(?:周|星期)\s*[一二三四五六日天1-7]/g, ' ');
  for (const word of ['今天', '今日', '明天', '明日', '后天', '大后天', '月底', '月末']) {
    text = text.split(word).join('');
  }
  for (const word of ALL_ACTION_WORDS) {
    text = text.split(word).join('');
  }
  text = text.replace(/[^\u4e00-\u9fa5a-zA-Z0-9]/g, '');
  // 去掉「把 / 的 / 尽快 / 麻烦」这类虚词，只留事项本身
  for (const word of ['麻烦', '帮忙', '尽快', '抓紧', '把', '的', '了', '吧', '呢', '啊', '一下', '这个', '那个']) {
    text = text.split(word).join('');
  }
  return text.toLowerCase();
}

/** 二元组 Jaccard 相似度，0~1 */
export function similarity(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const grams = (s) => {
    if (s.length < 2) return new Set([s]);
    const set = new Set();
    for (let i = 0; i < s.length - 1; i += 1) set.add(s.slice(i, i + 2));
    return set;
  };
  const ga = grams(a);
  const gb = grams(b);
  let inter = 0;
  for (const g of ga) if (gb.has(g)) inter += 1;
  const union = ga.size + gb.size - inter;
  return union === 0 ? 0 : inter / union;
}

/**
 * 月历上那枚来源小标签
 * 别人说的：飞书 · 群名 · 谁说的
 * 我说的：  飞书 · 群名 · 我
 */
export function buildSourceLabel(chatName, senderName, mine) {
  const chat = (chatName || '').trim();
  const who = mine ? '我' : (senderName || '').trim();
  const parts = ['飞书'];
  if (chat) parts.push(chat);
  if (who && who !== chat) parts.push(who);
  return parts.join(' · ');
}

/**
 * 两条候选是不是同一件事：同一天 + 指纹够像
 * （不同渠道说同一件事、同一个人说两遍、群里和私聊各说一次，都只记一条）
 */
export function isSameThing(a, b, threshold = 0.62) {
  if (!a || !b) return false;
  if (a.date !== b.date) return false;
  const fa = a.fingerprint ?? fingerprint(a.text ?? '');
  const fb = b.fingerprint ?? fingerprint(b.text ?? '');
  if (!fa || !fb) return true; // 两边都只剩日期，视为同一件
  if (fa === fb) return true;
  // 短的被长的完整包住（「周报」⊂「周报和月报」）也算同一件
  const [short, long] = fa.length <= fb.length ? [fa, fb] : [fb, fa];
  if (short.length >= 2 && long.includes(short)) return true;
  return similarity(fa, fb) >= threshold;
}

