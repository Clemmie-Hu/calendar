---
name: git-publish-safety
description: 提交/推送代码前的泄密自检与脱敏技能。用于每次 git commit、git push、建 PR/MR 之前，以及新建公开仓库、把私有项目开源、给别人开协作权限之前；检查明文密码与密钥是否进库、git remote 里是否夹带 token、.gitignore 是否漏了构建产物和大文件、暂存区有没有混进本机配置文件，并把真实账号 ID、会话名、同事姓名、本机路径脱敏成占位符。用户说"提交前检查一下""别把密码传上去""token 别写进仓库配置""脱敏一下再提交""准备开源"时使用。
---

# 提交前泄密自检 + 脱敏（git-publish-safety）

## 何时执行

- 每次 `git commit` / `git push` / 建 PR 之前，**先跑检查再提交**，不靠记忆
- 新建公开仓库、把私有项目开源、给外部人开权限之前
- 需要临时用 token 推送（`https://user:token@...`）时，推送前后各查一次
- **每次提交都要做脱敏**：代码能提交，真实数据不能

## 五条硬规则

1. **凭据只在本机，永不入库**：密码、token、连接串不进源码。改走环境变量或 `*.local-config.json`（`**/local-config.json` 进 `.gitignore`），仓库里只放 `local-config.json.example` 模板，值是占位符。
2. **token 不进 git 配置**：`git remote -v` 里不允许出现 `https://<user>:<token>@github.com/...`。需要凭据时用系统凭据库（Windows Credential Manager / `git credential fill`）；确实要临时塞 token，就 push 完立刻 `git remote set-url origin <干净URL>` 还原，并复核。
3. **构建产物与大目录永不入库**：`node_modules/`、`dist/`、`**/src-tauri/target/`、`*.exe`、`*.log`、临时截图、`*.zip` 源码包。`.gitignore` 里的路径要能真拦住——用 `**/target/` 而不是 `target/`，否则子目录里的产物照样进库。
4. **合并前看体量**：暂存区出现单文件 >50MB、或总文件数比预期暴涨（典型是误加 `node_modules`），立刻停手回退暂存。
5. **文档、测试用例、注释一律先脱敏**：真实数据可以留在本机，不能留在仓库。

## 脱敏清单（第 5 条规则的执行口径）

| 类型 | 真实值长什么样 | 换成什么 |
|---|---|---|
| 飞书 open_id / chat_id / union_id | `ou_` + 32 位十六进制、`oc_…`、`on_…` | `ou_xxxxxxxx…`、`oc_xxxxxxxx…` |
| tenant_key | `tenant_key: <16 位十六进制>` | `<租户标识>` 或删掉 |
| 群名 / 会话名 | 真实公司群、项目群全名 | `某项目对接群`、`某客户群` |
| 同事姓名 / 客户名 | 真实中文姓名、英文名 | `张三`、`客户` |
| 消息原文 | 带人名、项目代号的一句话 | 改成同结构的虚构句，**断言里的期望值要同步改** |
| 本机绝对路径 | `C:\Users\<用户名>\…`、`sandbox_envs_dir\…` | `<本机路径>` |
| 手机号 / 工号 / 内网域名 | `138…`、`HL12345`、`*.corp.local` | `<手机号>`、`<工号>`、`<内网地址>` |
| 导出报告 / dry-run 结果 / 运行日志 | 含真实消息与姓名的 md、log | **加进 `.gitignore`，不入库**（本机留档） |
| 数据库名 / 实例地址 | 真实业务库名、生产实例 IP | `<库名>`、`<实例地址>`，只在 `local-config.json` 里写真实值 |

脱敏顺序：**先脱敏，再 `git add`，再跑脚本**。已经 add 的文本要 `git add` 一次覆盖暂存区内容，否则提交的还是旧值。

## 检查步骤

1. `git status --short`：确认改动范围对得上预期，没有莫名文件
2. **按上面的清单过一遍待提交的 `.md` / 测试用例 / 注释**，把真实标识换掉；导出报告与日志走 `.gitignore`
3. 跑本目录的 `check-secrets.ps1`（在仓库根执行，检查的是暂存区）：全部 PASS 才继续；第 7 节出现 `WARN 飞书 · xxx` 时要人工确认群名/姓名已经换掉
4. `git diff --cached --stat`：看文件数与体量，异常就 `git restore --staged <path>` 退出来
5. `git remote -v`：URL 必须是干净的 `https://github.com/<owner>/<repo>.git`
6. 提交后复核：`git log --oneline -1`、`git show --stat HEAD`
7. 推送公开仓库后抽查远端：`git ls-tree -r --name-only origin/<branch>` 里不应出现 `node_modules/`、`target/`、`local-config.json`、`.env`；再抽查一遍文档里没有真实 ID：`git grep -n -E 'ou_[0-9a-f]{20,}|oc_[0-9a-f]{20,}' origin/<branch>`

## 踩过的坑（写进检查脚本里了）

- `.gitignore` 写 `target/` 只挡根目录，Rust/Tauri 工程得写 `**/src-tauri/target/`，否则 1GB 构建产物直接进暂存区
- 硬编码密码的默认值写法最容易被忽略（源码里直接写死一个 `password` 字面量）：
  改成先读环境变量、再读本机 `local-config.json`、最后给空串，并把该文件 gitignore 掉
- 推送时图省事把 token 塞进 remote URL，推完忘了还原 → token 留在 `.git/config`，也可能被 `git remote -v` 的输出带进截图、日志、聊天记录
- 为了看进度用 `Get-Process | Select-Object -First N` 这类截断管道处理 git 输出，会让 `git add` 半途中断、留下 `.git/index.lock`；git 输出别走截断管道
- 最容易漏的是**测试用例和设计文档**：函数能提交，但 `buildSourceLabel('真实项目群', '真实姓名')` 这种断言、以及 dry-run 报告里的消息原文，会把内部信息一起带上去

## 用法

```powershell
Set-Location <仓库根>
pwsh -File .\skills\git-publish-safety\check-secrets.ps1
```

输出每行 `PASS` / `FAIL` / `WARN`，有 FAIL 时退出码为 1，按提示处理后再提交。
