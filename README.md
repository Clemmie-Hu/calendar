# calendar

一个「宠物日历」的三种实现，放在同一个仓库里：

| 目录 | 是什么 | 技术栈 |
|---|---|---|
| [`日历/`](./日历) | 第一版：妙搭（Doubao 低代码）托管的网页版宠物日历，含原始需求、对话记录和源码包 | React 19 + Vite + Tailwind v4 + NestJS + PostgreSQL |
| [`桌面日历/`](./桌面日历) | 第二版：把它改造成 Windows 桌面摆件，可拖动、置顶、点开变大月历 | Tauri 2 + React 19 + Vite + Tailwind v4 + Express + PostgreSQL |
| [`桌面日历-飞书/`](./桌面日历-飞书) | 第三版：在桌面摆件上加飞书联动，对话里带日期的派活/发布自动进日历 | 同上 + `lark-cli`（只读飞书） |

三个版本互不干扰：飞书版用独立端口 `3101`、独立库 `desktop_calendar_feishu`、
独立应用标识与进程名，可以和原版同时装在一台机器上。

## 桌面日历（桌面日历/）

- 默认贴在屏幕右下角，透明无边框、始终置顶、不占任务栏
- 既能用鼠标拖动，也能用托盘菜单回到右下角；位置会被记住
- 点一下宠物就展开成 900×700 的月历，点桌面任意处自动收起
- 日程存本机 PostgreSQL，后端是个只监听 `127.0.0.1:3100` 的小 Express 服务
- 宠物会按节气换装，右下角小饭团数量 = 未完成日程数

详细说明看 [`桌面日历/README.md`](./桌面日历/README.md)，改动历史看 [`桌面日历/版本记录.md`](./桌面日历/版本记录.md)。

## 快速开始（桌面日历）

```bash
cd 桌面日历
npm install
cd server && npm install && cd ..
# 复制 server/local-config.json.example 为 server/local-config.json，填好数据库密码
node server/index.js          # 先起后端
npm run tauri build --no-bundle   # 产物在 src-tauri/target/release/
```

数据库准备（PostgreSQL 14+，需要 `pgcrypto` 的 `gen_random_uuid()`）：

```sql
CREATE ROLE calendar_app LOGIN PASSWORD '换成你自己的密码';
CREATE DATABASE desktop_calendar OWNER calendar_app ENCODING 'UTF8';
```

表结构由后端启动时自动创建，见 `桌面日历/README.md`。

## 桌面日历 · 飞书版（桌面日历-飞书/）

底座就是上面那个桌面摆件，多了一层「从飞书对话里抓日程」：

- **别人派活**：`日期 + 交给我/给我/发我` → 先挂起，等你回 `好的 / ok` 或在那条消息上加 `Get` 类表情才落库
- **你自己说**：`日期 + 发布/发版/上线/交给你` → 直接记
- **一件事只记一条**：消息 ID + 同日事项指纹 + 已有日程，三层去重；免打扰群不扫
- **不用你额外操作**：只在「前台是飞书 + 你刚动过手 + 停手 2.5 秒」时抓一次，抓最近 10 分钟、最活跃 2 个会话，单次约 3.7 秒
- **月历里标来源**：`飞书 · 群名 · 谁说的`，当天详情可「打开原消息」
- **取数方式**：用你本人的身份只读，不建机器人（机器人收不到别人私聊你的消息）

```powershell
cd 桌面日历-飞书
npm install; cd server; npm install; cd ..
Copy-Item server\local-config.json.example server\local-config.json   # 填数据库密码、lark-cli 路径、open_id
.\启动-飞书版.cmd                # 起后端(3101) + 桌宠；开机自启也走这条链路
```

详细规则、接口与限制见 [`桌面日历-飞书/README.md`](./桌面日历-飞书/README.md)。

## 说明

- 数据库密码、本机配置都走 `server/local-config.json` 或环境变量，仓库里不含任何真实凭据
- `node_modules/`、`dist/`、`src-tauri/target/` 已忽略，克隆后按上面步骤自行安装构建
