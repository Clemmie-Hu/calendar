# calendar

一个「宠物日历」的两次实现，放在同一个仓库里：

| 目录 | 是什么 | 技术栈 |
|---|---|---|
| [`日历/`](./日历) | 第一版：妙搭（Doubao 低代码）托管的网页版宠物日历，含原始需求、对话记录和源码包 | React 19 + Vite + Tailwind v4 + NestJS + PostgreSQL |
| [`桌面日历/`](./桌面日历) | 第二版：把它改造成 Windows 桌面摆件，可拖动、置顶、点开变大月历 | Tauri 2 + React 19 + Vite + Tailwind v4 + Express + PostgreSQL |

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

## 说明

- 数据库密码、本机配置都走 `server/local-config.json` 或环境变量，仓库里不含任何真实凭据
- `node_modules/`、`dist/`、`src-tauri/target/` 已忽略，克隆后按上面步骤自行安装构建
