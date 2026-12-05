// 规则自测：node server/feishu/rules.test.mjs
import {
  parseDate, classifyMessage, isConfirmText, isConfirmEmoji, buildTitle,
  fingerprint, similarity, isSameThing, buildSourceLabel,
} from './rules.js';

const MY = 'ou_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx';
const base = new Date(2026, 11, 5); // 2026-12-05 周六
let pass = 0;
let fail = 0;

function eq(name, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) { pass += 1; } else { fail += 1; console.log(`FAIL ${name}\n  期望 ${JSON.stringify(expected)}\n  实际 ${JSON.stringify(actual)}`); }
}

const d = (t) => parseDate(t, base)?.date ?? null;

eq('中文日期', d('12月8日 交给我'), '2026-12-08');
eq('中文日期带号', d('12月28号交给我'), '2026-12-28');
eq('斜杠日期', d('12/8 发布'), '2026-12-08');
eq('横杠日期', d('12-8给你'), '2026-12-08');
eq('点号日期', d('12.14 发布好了我会去通知客户'), '2026-12-14');
eq('全角斜杠', d('12／8 交给我'), '2026-12-08');
eq('完整年月日', d('2026年12月8日交给我'), '2026-12-08');
eq('明天', d('明天交给我'), '2026-12-06');
eq('大后天', d('大后天 给你'), '2026-12-08');
eq('本周五', d('本周五交给我'), '2026-12-11');
eq('下周一', d('下周一 发布'), '2026-12-07');
eq('裸周五(今天周六→下周五)', d('周五交给我'), '2026-12-11');
eq('月底', d('月底交给我'), '2026-12-31');
eq('已过去的月份顺延到明年', d('1月3日交给我'), '2027-01-03');
eq('没有日期', d('这个交给我吧'), null);
eq('时间不算日期', d('10:30 交给我'), null);

eq('别人派活', classifyMessage('12月8日 交给我', 'ou_other', MY).kind, 'handover');
eq('别人-给我', classifyMessage('12月8日给我', 'ou_other', MY).kind, 'handover');
eq('别人-交付', classifyMessage('12.14 交付上线', 'ou_other', MY).kind, 'handover');
eq('别人-上线', classifyMessage('12月8日上线', 'ou_other', MY).kind, 'handover');
eq('别人-泛给不算', classifyMessage('12月8日给大家发个通知', 'ou_other', MY).kind, null);
eq('本人发布', classifyMessage('12月8日 发布', MY, MY).kind, 'self');
eq('本人发版', classifyMessage('12月8日发版', MY, MY).kind, 'self');
eq('本人给你', classifyMessage('12月8日给你', MY, MY).kind, null);
eq('本人确认', classifyMessage('ok get', MY, MY).kind, 'confirm');
eq('本人-好的是确认不是日程', classifyMessage('好的', MY, MY).kind, 'confirm');
eq('本人闲聊', classifyMessage('这个我看看', MY, MY).kind, null);

eq('确认-好的', isConfirmText('好的'), true);
eq('确认-ok', isConfirmText('OK'), true);
eq('确认-ok get', isConfirmText('ok get'), true);
eq('确认-带标点', isConfirmText('好的！'), true);
eq('确认-好嘞', isConfirmText('好嘞'), true);
eq('非确认-长句', isConfirmText('好的，我今天发你'), false);
eq('确认-表情Get', isConfirmEmoji('Get'), true);
eq('确认-表情ROSE', isConfirmEmoji('ROSE'), false);

eq('标题去日期', buildTitle('12月8日 交给我', '12月8日'), '交给我');
eq('标题保留信息', buildTitle('12月8日 把周报交给我', '12月8日'), '把周报交给我');
eq('标题去图片占位', buildTitle('12.14 发布好了我会去通知客户 ![Image](img_v3_02182_x)', '12.14'), '发布好了我会去通知客户');

// 一件事只记一条
eq('指纹去动作词', fingerprint('12月8日 把周报交给我'), '周报');
eq('同一件事-群里和私聊', isSameThing(
  { date: '2026-12-08', text: '12月8日 把周报交给我' },
  { date: '2026-12-08', text: '12.8 周报尽快交付' },
), true);
eq('不同事-同一天', isSameThing(
  { date: '2026-12-08', text: '12月8日 把周报交给我' },
  { date: '2026-12-08', text: '12月8日 上线新版本' },
), false);
eq('不同天-同一件事', isSameThing(
  { date: '2026-12-08', text: '把周报交给我' },
  { date: '2026-12-09', text: '把周报交给我' },
), false);
eq('相似度自身', similarity('把周报', '把周报'), 1);

// 来源标签
eq('标签-别人', buildSourceLabel('某项目对接群', '张三', false), '飞书 · 某项目对接群 · 张三');
eq('标签-私聊', buildSourceLabel('张三', '张三', false), '飞书 · 张三');
eq('标签-我发的', buildSourceLabel('CRM-泰国基地', '胡淋', true), '飞书 · CRM-泰国基地 · 我');

console.log(`\n通过 ${pass} / ${pass + fail}`);
process.exit(fail === 0 ? 0 : 1);
