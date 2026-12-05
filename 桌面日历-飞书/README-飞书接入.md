# 桌面日历·飞书版 —— 飞书对话框自动记日程

基于 `D:\Program Files\豆包\桌面日历` 复制而来（界面、桌宠、月历全部沿用），新增一块"从飞书对话框里自动长日程"的能力。

## 规则一览

| 场景 | 谁说的 | 条件 | 处理 |
|---|---|---|---|
| A 派活 | 别人 | 含日期 + `交给我` | 进待确认队列，等**你**确认 |
| B 发布 | 你 | 含日期 + `发布` | 直接记 |
| C 转交 | 你 | 含日期 + `给你` | 直接记 |

**确认方式**（只认你本人做的动作）

- 文字：在同一会话回一句 `好的 / 好 / 可以 / 行 / 收到 / 没问题 / ok / ok get / okk / 好滴 / 妥`
- 表情：在**别人那条消息**上加 `Get`（就是 ok get 手势）、`OK`、`THUMBSUP`、`DONE`、`CheckMark`、`Yes`、`666`

日期认：`12月8日` `12月8号` `12/8` `12-8` `12.14` `2026年12月8日` `今天` `明天` `后天` `大后天` `本周五` `下周五` `周五` `月底`；解析不出日期就不记。

## 现在能跑什么

```powershell
cd "D:\Program Files\豆包\桌面日历-飞书"
node server\feishu\rules.test.mjs   # 规则自测，31 条断言
node server\feishu\scan.js          # dry-run：只读飞书，不写库，输出 dry-run-结果.md
```

`scan.js` 是**只读**的：调本机 lark-cli 用你自己的身份拉会话与消息，跑规则，出一张"会记 / 会等确认 / 待确认"的表，不碰数据库。

## 配置：`server/local-config.json`

```json
{
  "pgDatabase": "desktop_calendar_feishu",
  "feishu": {
    "enabled": true,
    "provider": "cli",
    "larkCliPath": "…\\lark-cli.exe",
    "myOpenId": "ou_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
    "lookbackDays": 3,
    "maxChats": 30,
    "intervalSeconds": 90,
    "chats": []
  }
}
```

- `chats` 留空 = 扫描全部会话（**消息免打扰的会话由 `--exclude-muted` 自动排除**）；想只盯几群就填群名或 chat_id
- `myOpenId`：判断"我发的"还是"对方发的"，改账号必须改这里
- 该文件已在 `.gitignore`，不会被推到仓库

## 取数原理（为什么不用机器人）

飞书机器人只能收到"它自己在的会话"里的消息：单聊仅限用户发给机器人的、群聊要 @机器人 或申请敏感权限 `im:message.group_msg`。别人私聊你派活，机器人永远看不到。

所以这里改用**你本人的用户身份只读**：

- `lark-cli im +chat-list --types=p2p,group --exclude-muted` → 会话清单
- `lark-cli im +chat-messages-list --chat-id … --start …` → 增量消息 + 表情回复

已实测可用字段：`content`、`sender.id`（open_id）、`sender.name`、`create_time`、`message_app_link`、`reactions.details[].emoji_type` 与 `operator.operator_id`。

## 已知限制

1. `lark-cli.exe` 目前位于豆包会话的沙箱目录，**路径会变**；失效时把 `feishu.larkCliPath` 换成新路径，或后续切到 `provider: "app"`（自建应用 + user_access_token）
2. 拉消息时偶尔出现 `reactions_partial_failed` 警告（个别消息的表情取不到），不影响文本规则；表情确认对这几条会失效
3. 只读：本程序不发任何飞书消息，也不会替你回话
4. 轮询是拉取式的，"确认"这个动作靠定时扫描发现，默认 90 秒一轮

## 下一步（未做）

- 待确认表 `feishu_pending` + 常驻扫描器 + 写库（含 `feishu_message_id` 唯一索引去重）
- 月历里的来源徽标（会话名 / 发送人 / 跳回原消息）
- 桌宠出现新日程时冒 `+1` 气泡
