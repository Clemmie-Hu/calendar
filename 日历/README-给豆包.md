# 日历小助手 · 交接说明（给豆包）

> 这是一只「桌面小宠物日历」全栈 Web 应用，由妙搭（AI 搭建）生成。本文档 + 源码 zip 是给你的全部材料，用于后续翻新、改版或修 bug。

## 一句话需求

右下角蹲一只小宠物，点开是一个带农历/节气的大格子月历，可以增删改查日程、标记完成；到期前 5/3/1 天可通过飞书消息提醒（提醒功能已开发完成但**未启用**）。

## 压缩包内容

| 文件 | 说明 |
|---|---|
| `日历应用源码.zip` | 应用最后一次提交的完整源码快照（妙搭导出，无 git 历史） |
| `README-给豆包.md` | 本文档：架构、数据、接口、设计规范、已知事项 |
| `本次对话记录.md` | 需求演进与决策记录（从最初想法到当前版本） |
| `截图/` | 界面截图，用于了解视觉风格 |

**没有"安装包"**：这是托管在妙搭平台上的 Web 应用，不是桌面软件，没有 exe/安装包。zip 里的就是全部代码。

## 技术栈与运行

- 前端：React 19 + TypeScript + Vite + Tailwind + shadcn/ui；农历/节气用 `lunar-javascript`；列表增删过渡用 `@formkit/auto-animate`；图表动画仅 CSS
- 后端：NestJS 10 + TypeScript，模块化（`server/modules/calendar`），路由前缀 `/api/calendar`
- 数据库：PostgreSQL + Drizzle ORM（平台托管，连接由环境注入，代码里不写连接串）
- 共享类型：`shared/api.interface.ts`（前后端共用契约）

本地跑起来（Node >= 22）：

```bash
npm install
npm run dev          # 前后端同时起
npm run lint         # 代码检查
npm run type:check   # 类型检查
```

注意：这是妙搭沙箱模板工程，登录态、数据库连接、文件上传都依赖平台运行时；脱离平台单独跑后端需要自己补鉴权与 PG 连接，纯前端 UI 可以直接跑起来看。

## 目录结构（关键路径）

```
client/src/
  pages/HomePage/          # 落地页（使用引导 + 空态）
  components/pet/           # 宠物：PetDock(壳) OnigiriSvg BubbleTeaSvg RiceCookerSvg wardrobe(节气衣橱)
  components/calendar/      # CalendarPanel(浮层) MonthGrid(月历) DayDetail EventForm calendar-utils(农历等)
  api/                      # 前端请求封装
server/modules/calendar/    # 日程 CRUD controller/service/dto
server/database/schema.ts   # PG 表定义（drizzle 生成物，勿手改）
shared/api.interface.ts     # 接口契约
AGENTS.md                    # 应用研发规范（架构+设计规范，最权威）
docs/                        # openapi.json 等
```

## 数据表（PG：calendar_events）

- `id`(uuid 主键) / `user_id` / `title`(≤200) / `content`(≤300 字) / `image_url`(可空，存 dataloom 上传后的 download_url 文本) / `event_date`(date) / `done`(bool 默认 false) / `notified_days`(jsonb，已提醒过的剩余天数，防重复提醒)
- 系统列：`_created_at/_created_by/_updated_at/_updated_by`（自动填充，勿改）
- 索引：`(user_id, event_date)`
- 单环境库（开发与生产共用），按 `req.userContext.userId` 过滤

## 接口契约

- `GET /api/calendar/events?year=YYYY&month=M&scope=all|done|undone` → `{ items: CalendarEvent[] }`
- `GET /api/calendar/pending-summary` → `{ count: number }`（全部未完成数，含逾期，决定小饭团数量）
- `POST /api/calendar/events`（title/date 必填）
- `PATCH /api/calendar/events/:id`（任意字段，含 done）
- `DELETE /api/calendar/events/:id`
- 全部登录态；写操作校验生效行数；service 抛 NestJS 内置异常

## 设计规范（必须遵守，详见 zip 内 AGENTS.md）

- 视觉主题「节气犬舍」：暖米白背景 hsl(42 40% 96%)、正文墨色 hsl(30 12% 22%)、主色柿橙 hsl(24 78% 52%)、强调青苔 hsl(150 35% 38%)
- 字体：标题 Ma Shan Zheng / 正文 Noto Sans SC / 数字 DM Sans；圆角 12px；图标线宽 2px
- 宠物矢量图统一：粗黑描边 stroke 3.8 / viewBox 0 0 120 / 平涂色块 / 圆点眼 + ω 笑嘴 + 腮红
- 宠物按星期切换：周一~五珍珠奶茶、周六/日电饭煲（`PetDock.tsx` 里按 `new Date().getDay()` 判断）；配饰按节气换装（`wardrobe.ts` 24 节气围巾/帽子），非节气日从固定衣橱随机
- 小饭团（黄色）最多 5 只代表未完成日程数，超出 +N 角标
- 动效只用 transform，`prefers-reduced-motion` 下关闭

## 当前状态与已知事项

1. **飞书提醒未启用**：cron 触发器 `calendar_reminder_daily`（每天 08:30 检查未来 5/3/1 天未完成日程）已建但 inactive——应用未绑定飞书、未发布。启用路径：绑定飞书应用 → 发布应用 → ENABLE 触发器。代码在自动化任务里。
2. 图片上传：前端 dataloom SDK 直传云存储，库里只存 URL 文本。
3. 数据是用户真实日程，修 bug 时不要整表清空或批量删数据。
4. 常用排障：`npm run lint` / `npm run type:check`；改数据库结构要重新生成 `schema.ts`，禁止手改。

## 近期改动（2026-12-04）

- 大饭团改为按星期切换的宠物（工作日珍珠奶茶 / 周末电饭煲）
- 电饭煲造型重画：大锅盖、腮红、蒸汽、旋钮，帽子戴上时藏旋钮
- 月历行高改为按面板高度均分拉伸，面板底部不再留大片空白
