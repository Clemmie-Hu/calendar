# 桌面日历 · 桌面小摆件版

把原来跑在浏览器里的「宠物日历」做成 Windows 桌面摆件：一只奶茶小宠物蹲在桌面右下角，
不占任务栏、不挡桌面图标，点开是带农历和节气的月历，收起还是一只小宠物。

数据放在**本机 PostgreSQL**，桌面端通过本机接口读写——这样后期接飞书提醒时，
把同一份后端搬到服务器、或者在本机挂定时任务，都不用动数据模型。

## 三块东西

| 部件 | 位置 | 说明 |
|---|---|---|
| 桌面摆件（Tauri 壳 + React UI） | 本目录 | 透明置顶窗口，只负责界面 |
| 本地接口服务（Express） | `server\` | `http://127.0.0.1:3100`，接口契约同原妙搭版 |
| 数据库（PostgreSQL 16） | `D:\database\MESPostgreSQL` | 独立库 `desktop_calendar`，不动 MES 那几套库 |

## 怎么用

- **开机自启**：右键托盘图标 → 勾「开机自启」
- **拖动**：按住宠物拖，窗口跟着走；松手就把位置记下来（`%APPDATA%\com.hulin.desktopcalendar\position.json`），下次开机还在原处
- **展开/收起**：点宠物展开月历；`Esc`、右上角 `×`、或点桌面任意地方都会自动收起
- **托盘菜单**：显示/隐藏、回到右下角、开机自启、退出（左键点图标也能显示/隐藏）
- **点击穿透**：宠物以外的透明像素不挡鼠标，可以直接点桌面图标

## 让后端跟着开机（建议做一次）

数据在本机 PostgreSQL 里，后端 `server` 得常驻，否则摆件读不到数据（面板会提示「本地服务可能没启动」）。
桌面端自己不用管，点一次托盘里的「开机自启」即可；后端用计划任务拉起，以普通用户身份执行一次：

```powershell
schtasks /create /tn "桌面日历-本地服务" /tr "\"C:\Program Files\nodejs\node.exe\" \"D:\Program Files\豆包\桌面日历\server\index.js\"" /sc onlogon /rl limited /f
```

删掉：`schtasks /delete /tn "桌面日历-本地服务" /f`。手动起服务：双击 `server\start-server.cmd`。

## 启动与开发

```powershell
# 1) 起后端（日常由开机任务自动拉起，手动起是这样）
cd "D:\Program Files\豆包\桌面日历\server"; node index.js

# 2) 起桌面端（开发模式，带热更新）
cd "D:\Program Files\豆包\桌面日历"; .\build.cmd dev

# 3) 打包
cd "D:\Program Files\豆包\桌面日历"; .\build.cmd
```

产物：

| 路径 | 说明 |
|---|---|
| `src-tauri\target\release\desktop-calendar.exe` | 绿色版可执行文件 |
| `src-tauri\target\release\bundle\nsis\*.exe` | 安装包（`npx tauri build` 带打包时生成） |

## 数据库

库名 `desktop_calendar`，账号 `calendar_app`（仅本机，密码在 `server\index.js` 里可改）。

```sql
CREATE TABLE calendar_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL DEFAULT 'local',
  title varchar(200) NOT NULL,
  content varchar(300),
  image_url text,              -- 前端压到 1000px 的 data URL
  event_date date NOT NULL,
  done boolean NOT NULL DEFAULT false,
  notified_days jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
```

建库脚本（已执行过，重装时用）：

```sql
CREATE ROLE calendar_app LOGIN PASSWORD '换成你自己的密码';
CREATE DATABASE desktop_calendar OWNER calendar_app ENCODING 'UTF8';
```

密码不要写死在代码里：复制 `server/local-config.json.example` 为
`server/local-config.json`（已被 `.gitignore` 忽略），把 `pgPassword` 填成实际密码；
也可以用环境变量 `PGPASSWORD` 覆盖。

备份：`pg_dump -U calendar_app -d desktop_calendar > calendar.sql`。
删除日历数据：`DROP DATABASE desktop_calendar;` 不影响 MES 的 `mes_*` 库。

## 接口

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/calendar/events?year=&month=&scope=all\|done\|undone` | 月视图列表 |
| GET | `/api/calendar/pending-summary` | 未完成总数（决定小饭团数量） |
| POST | `/api/calendar/events` | 新建 |
| PATCH | `/api/calendar/events/:id` | 修改（含 done） |
| DELETE | `/api/calendar/events/:id` | 删除 |
| GET | `/api/health` | 健康检查 |

字段与 `src/types.ts` 一致（camelCase），与妙搭版的 `/api/calendar/*` 完全对齐。

## 目录结构

```
src/
  app.tsx                     摆件壳：收起/展开、窗口尺寸、点穿开关、失焦收起
  components/pet/             PetDock、奶茶/电饭煲/饭团 SVG、二十四节气换装
  components/calendar/        CalendarPanel、MonthGrid、DayDetail、EventForm
  components/ui/              shadcn 基础组件
  api/calendar/index.ts       React Query hooks → 调 127.0.0.1:3100
  lib/window.ts               窗口尺寸/位置、拖动、可点区域上报
server/
  index.js                    Express + pg，启动时自动建表
  start-server.cmd            手动起服务
src-tauri/
  src/main.rs                 透明置顶窗口、托盘、点穿轮询、位置记忆（读写 position.json）
  tauri.conf.json             窗口与打包配置
assets/
  预览-桌面摆件.png / 预览-展开月历.png   实机效果
```

## 后期接飞书提醒怎么走

1. 后端已经在库里留了 `notified_days jsonb`，逻辑按原版来：到期前 5/3/1 天查未完成日程。
2. 把 `server\` 搬到常开的机器（本机也行，但要 24 小时开机），加一个每天 08:30 的定时任务。
3. 用 `@larksuiteoapi/node-sdk` 发消息（zip 里的 `calendar.automation.ts` 有现成写法可抄），
   把 `user_id` 换成飞书 `open_id`。

## 已知限制

1. **提醒未实现**：当前只有数据模型，没有定时发送。
2. **本机单实例**：换电脑要迁 `desktop_calendar` 库。
3. **接口无鉴权**：只监听 `127.0.0.1`，别把 3100 端口暴露到外网。
4. 透明窗口依赖 WebView2（本机 158.x）；远程桌面里颜色可能发灰。
5. 后端没起来时摆件仍会显示，点开月历会提示「读不到日程」——不是丢数据。
6. 没做安装包：整个 `桌面日历` 文件夹可以整体搬走/备份，换机器记得同时迁库。

## 环境备忘（重装系统时看）

1. VS 2026 只装了编译器没装 C++ 运行库，`link.exe` 报 `LNK1104: 无法打开 msvcrt.lib`。
   补装组件 `Microsoft.VisualStudio.Component.VC.Tools.x86.x64` 后正常。
2. rustup 在本机无法创建 shim 硬链接（安全软件拦截，os error 183），
   `%CARGO_HOME%\bin` 里没有 `cargo.exe`。`build.cmd` 直接指向工具链 bin 目录：
   `D:\Program Files\Rust\rustup\toolchains\stable-x86_64-pc-windows-msvc\bin`。
