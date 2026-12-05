# 桌面日历 · 飞书版

在 [`../桌面日历`](../桌面日历) 的基础上分叉出来的一支：还是一只蹲在桌面右下角的小宠物，
但日程可以从**飞书对话里自动抓**——别人派活、你自己说发布，带日期的句子会自动变成日历条目，
并在月历里标出「飞书 · 群名 · 谁说的」。

和原版并行安装、互不干扰：独立端口、独立数据库、独立应用标识与进程名。

## 和原版的区别

| | 桌面日历（原版） | 桌面日历 · 飞书版 |
|---|---|---|
| 端口 | `127.0.0.1:3100` | `127.0.0.1:3101` |
| 数据库 | `desktop_calendar` | `desktop_calendar_feishu` |
| 应用标识 | `com.hulin.desktopcalendar` | `com.hulin.desktopcalendar.feishu` |
| 进程名 | `desktop-calendar.exe` | `desktop-calendar-feishu.exe` |
| 后端启动 | 需自己挂计划任务 | **桌宠启动时自动拉起**（已监听就跳过） |
| 日程来源 | 只有手动新建 | 手动新建 + 飞书对话 |

## 抓取规则

**别人说的**（要你确认才落库，避免把群公告当待办）

| 出现 | 处理 |
|---|---|
| 日期 + `交给我 / 给我 / 发我 / 传我 / 给到` 等强词 | 进待确认队列 |
| 日期 + `交付 / 上线 / 验收 / 提交` 等弱词 | 仅当**私聊**或句子里有「我」、且不超过 120 字，才进待确认队列 |
| 你在该条消息上加 `Get` `OK` `👍` 类表情 | 确认，落成日程 |
| 你回 `好的 / 好 / 可以 / ok / ok get` | 确认，落成日程（派活在更早窗口也能补上） |

**你自己说的**（直接落库）

| 出现 | 处理 |
|---|---|
| 日期 + `发布 / 发版 / 上线 / 出包 / 交给你` 等 | 直接记一条 |

**通用约束**

- 一个对话里一件事只记一条：`消息 ID` 唯一 → 同日「事项指纹」相似度 ≥0.62 → 与该日已有日程比对
- 免打扰的群不扫；解析不出日期的不记
- 待确认的派活 7 天没确认自动作废

## 触发方式：不用你做任何额外操作

不做定时全量轮询（太占内存）。桌宠每 500ms 问一次系统两件事：

1. 前台窗口是不是飞书（按进程名 `feishu.exe` 判断）
2. 你距上一次键鼠操作过了多久（`GetLastInputInfo`）

**你在飞书里动过手（打字、点表情、点消息）→ 停手 ≥2.5 秒 → 距上次抓取 ≥25 秒**，才抓一次，
范围是「最近 10 分钟 + 最活跃的 2 个会话」。单次约 3.7 秒，不在飞书里就完全不动作。
抓到新日程时，宠物上方弹 6 秒提示（`飞书 · 已记入 12-14：…`）。

## 取数原理

用**你本人的用户身份只读**飞书，不建机器人。原因：机器人只能收到「它自己在的会话」，
别人私聊你派活它永远收不到；群内全量消息还要申请敏感权限 `im:message.group_msg`。

只读接口由 `lark-cli` 提供（`im +chat-list`、`im +chat-messages-list`），
返回的消息、表情、发送人、会话名会经过 `server/feishu/rules.js` 判定后落库。
写库只存标题 + `飞书 · 群名 · 谁说的` 来源标签 + 原消息链接，**不存消息全文**。

## 安装与启动

```powershell
# 1) 依赖
npm install
cd server; npm install; cd ..

# 2) 配置：复制模板后填真实值（该文件已被 .gitignore 忽略）
Copy-Item server\local-config.json.example server\local-config.json
#    pgPassword 填本机数据库密码
#    feishu.larkCliPath  填 lark-cli.exe 的本机绝对路径
#    feishu.myOpenId     填你自己的 open_id（lark-cli contact +get-user 可取）

# 3) 建库（只需一次）
#    CREATE ROLE calendar_app LOGIN PASSWORD '换成你自己的密码';
#    CREATE DATABASE desktop_calendar_feishu OWNER calendar_app ENCODING 'UTF8';

# 4) 一键起「后端 + 桌宠」
.\启动-飞书版.cmd

# 5) 重新打包
.\build.cmd
```

**开机自启**：桌宠每次启动都会把自己写进 `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`
（值名 `DesktopCalendarFeishu`，路径是当前 exe），并顺手检查 3101 端口——没起就把后端拉起来
（优先用 `C:\Program Files\nodejs\node.exe`，不弹黑框）。所以开机只会有一个桌宠，后端跟着来。

## 接口

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/calendar/events?year=&month=&scope=` | 月视图列表（含 `source`/`feishu*` 字段） |
| GET | `/api/calendar/pending-summary` | 未完成总数（决定小饭团数量） |
| POST / PATCH / DELETE | `/api/calendar/events[/:id]` | 新建 / 修改 / 删除 |
| POST | `/api/feishu/pull` | 触发一次抓取（body: `trigger`、`lookbackMinutes`、`maxChats`） |
| GET | `/api/feishu/status` | 待确认条数 + 飞书日程总数 |
| GET | `/api/health` | 健康检查 |

## 数据表

`calendar_events` 在原表上加了飞书来源列：`source`、`feishu_message_id`（唯一索引，同一条消息只入一次）、
`feishu_chat_id`、`feishu_chat_name`、`feishu_sender`、`feishu_link`、`fingerprint`。

`feishu_pending`：待确认队列，存派活原文、解析出的日期、标题、来源，确认后置 `confirmed`，
7 天未确认置 `expired`。

## 目录结构

```
src/
  lib/feishuWatcher.ts        零操作触发：前台判断 + 空闲判断 + 抓取节流
  components/pet/PetDock.tsx  桌宠：待办饭团、抓取提示、关闭按钮
  components/calendar/        MonthGrid 带「飞书」标、DayDetail 带来源徽标与「打开原消息」
server/
  index.js                    Express + pg，建表、日历接口、/api/feishu/*
  feishu/rules.js             日期解析、句式判定、确认判定、标题清洗、事项指纹、来源标签
  feishu/rules.test.mjs       46 条断言：node server\feishu\rules.test.mjs
  feishu/cli.js               lark-cli 封装（剥 warning 行、只读）
  feishu/pull.js              一次「拉取 → 判定 → 落库」，含三层去重
  feishu/scan.js              只读 dry-run，输出报告不写库
src-tauri/src/main.rs         Tauri 壳 + window_activity（前台/空闲）+ open_link + 后端自启
```

## 已知限制

1. **只读**：不会以你的名义发任何消息，只读会话与表情。
2. **依赖 lark-cli 登录态**：登录过期后抓取会静默失败，需要重新登录 CLI。
3. **表情确认有时效**：只在「最近 10 分钟」窗口内能看到消息上的表情；更早的表情不会补抓。
4. **弱词可能漏**：私聊里没有「我」、又超过 120 字的派活会被当成公告跳过。
5. **单机单实例**：换电脑要同时迁 `desktop_calendar_feishu` 库和 `local-config.json`。
6. **接口无鉴权**：只监听 `127.0.0.1`，不要把 3101 暴露到外网。

## 版本

- 目录名不带版本号（`<底座>-<联动对象>`），版本落在 `package.json` / `Cargo.toml` 和 git tag
- tag 规范：`<形态>-v<语义版本>`，例如 `feishu-v0.1.0`、`local-v0.3.4`
- 改动历史见 [`版本记录.md`](./版本记录.md)

## 隐私

- 真实数据库口令、`open_id`、`lark-cli` 路径只写在本机 `server/local-config.json`（已 gitignore）
- 仓库里只有 `local-config.json.example` 模板，值是占位符
- 文档与测试用例里的群名、姓名、账号 ID 一律用示例值；dry-run 报告与运行日志不入库
