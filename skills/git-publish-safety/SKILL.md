---
name: git-publish-safety
description: 提交/推送代码前的泄密自检技能。用于每次 git commit、git push、建 PR/MR 之前，以及新建公开仓库、把私有项目开源、给别人开协作权限之前；检查明文密码与密钥是否进库、git remote 里是否夹带 token、.gitignore 是否漏了构建产物和大文件、暂存区有没有混进本机配置文件。用户说"提交前检查一下""别把密码传上去""token 别写进仓库配置""准备开源"时使用。
---

# 提交前泄密自检（git-publish-safety）

## 何时执行

- 每次 `git commit` / `git push` / 建 PR 之前，**先跑检查再提交**，不靠记忆
- 新建公开仓库、把私有项目开源、给外部人开权限之前
- 需要临时用 token 推送（`https://user:token@...`）时，推送前后各查一次

## 四条硬规则

1. **凭据只在本机，永不入库**：密码、token、连接串不进源码。改走环境变量或 `*.local-config.json`（`**/local-config.json` 进 `.gitignore`），仓库里只放 `local-config.json.example` 模板，值是占位符。
2. **token 不进 git 配置**：`git remote -v` 里不允许出现 `https://<user>:<token>@github.com/...`。需要凭据时用系统凭据库（Windows Credential Manager / `git credential fill`）；确实要临时塞 token，就 push 完立刻 `git remote set-url origin <干净URL>` 还原，并复核。
3. **构建产物与大目录永不入库**：`node_modules/`、`dist/`、`**/src-tauri/target/`、`*.exe`、`*.log`、临时截图、`*.zip` 源码包。`.gitignore` 里的路径要能真拦住——用 `**/target/` 而不是 `target/`，否则子目录里的产物照样进库。
4. **合并前看体量**：暂存区出现单文件 >50MB、或总文件数比预期暴涨（典型是误加 `node_modules`），立刻停手回退暂存。

## 检查步骤

1. `git status --short`：确认改动范围对得上预期，没有莫名文件
2. 跑本目录的 `check-secrets.ps1`（在仓库根执行，检查的是暂存区）：全部 PASS 才继续
3. `git diff --cached --stat`：看文件数与体量，异常就 `git restore --staged <path>` 退出来
4. `git remote -v`：URL 必须是干净的 `https://github.com/<owner>/<repo>.git`
5. 提交后复核：`git log --oneline -1`、`git show --stat HEAD`
6. 推送公开仓库后抽查远端：`git ls-tree -r --name-only origin/<branch>` 里不应出现 `node_modules/`、`target/`、`local-config.json`、`.env`

## 踩过的坑（写进检查脚本里了）

- `.gitignore` 写 `target/` 只挡根目录，Rust/Tauri 工程得写 `**/src-tauri/target/`，否则 1GB 构建产物直接进暂存区
- 硬编码密码的默认值写法最容易被忽略（源码里直接写死一个 `password` 字面量）：
  改成先读环境变量、再读本机 `local-config.json`、最后给空串，并把该文件 gitignore 掉
- 推送时图省事把 token 塞进 remote URL，推完忘了还原 → token 留在 `.git/config`，也可能被 `git remote -v` 的输出带进截图、日志、聊天记录
- 为了看进度用 `Get-Process | Select-Object -First N` 这类截断管道处理 git 输出，会让 `git add` 半途中断、留下 `.git/index.lock`；git 输出别走截断管道

## 用法

```powershell
Set-Location <仓库根>
pwsh -File .\skills\git-publish-safety\check-secrets.ps1
```

输出每行 `PASS` / `FAIL`，有 FAIL 时退出码为 1，按提示处理后再提交。
