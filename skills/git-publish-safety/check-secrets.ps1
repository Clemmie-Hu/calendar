# 提交前泄密自检：明文凭据 / 夹带 token 的 remote / 漏网的构建产物
# 用法：在仓库根执行  pwsh -File .\skills\git-publish-safety\check-secrets.ps1
# 有任一 FAIL 时退出码 1

$ErrorActionPreference = 'Continue'
$fail = 0

function Ok($msg) { Write-Host "PASS  $msg" -ForegroundColor Green }
function Bad($msg) { Write-Host "FAIL  $msg" -ForegroundColor Red; $script:fail++ }
function Warn($msg) { Write-Host "WARN  $msg" -ForegroundColor Yellow }

if (-not (Test-Path '.git')) { Write-Host "不是 git 仓库根目录" -ForegroundColor Red; exit 2 }

Write-Host "`n== 1. remote 里是否夹带凭据 =="
$remotes = git remote -v 2>$null
if (-not $remotes) { Bad "没有配置 remote" }
foreach ($line in $remotes) {
    if ($line -match '^\S+\s+(\S+)\s+\((fetch|push)\)$') {
        $url = $Matches[1]
        if ($url -match '^https?://[^/@]+:[^/@]+@') { Bad "remote URL 里带用户名口令：$url（改回干净 URL）" }
        elseif ($url -match '(gho_|ghp_|ghs_|github_pat_|glpat-|sk-)[A-Za-z0-9_\-]{10,}') { Bad "remote URL 里疑似 token：$url" }
        else { Ok "remote 干净：$url" }
    }
}

Write-Host "`n== 2. .git/config 里是否有 token =="
if (Test-Path '.git/config') {
    $cfg = Get-Content '.git/config' -Raw
    if ($cfg -match '(gho_|ghp_|ghs_|github_pat_|glpat_)[A-Za-z0-9_\-]{10,}' -or $cfg -match 'url\s*=\s*https?://[^/@\s]+:[^/@\s]+@') {
        Bad ".git/config 里残留凭据，检查 remote/url 配置"
    } else { Ok ".git/config 无明文凭据" }
} else { Bad "找不到 .git/config" }

Write-Host "`n== 3. `.gitignore` 是否拦住构建产物与本机配置 =="
$need = @('node_modules/', 'dist/', '**/src-tauri/target/', '**/local-config.json', '.env')
$gi = if (Test-Path '.gitignore') { Get-Content '.gitignore' -Raw } else { '' }
if (-not $gi) { Bad "仓库根没有 .gitignore" }
foreach ($pattern in $need) {
    if ($gi -match [regex]::Escape($pattern)) { Ok ".gitignore 含 $pattern" }
    else { Bad ".gitignore 缺 $pattern（构建产物 / 本机密码可能进库）" }
}

Write-Host "`n== 4. 暂存区文件清单 =="
$staged = git diff --cached --name-only
if (-not $staged) { Ok "暂存区为空（本次只检查，不提交）" }
else {
    $risky = $staged | Where-Object {
        $_ -match '(^|/)(node_modules|target|dist)/' -or
        $_ -match '(^|/)local-config\.json$' -or
        $_ -match '(^|/)(\.env|\.env\.local)$' -or
        $_ -match '\.(pem|pfx|p12|key|keystore|jks)$' -or
        $_ -match '(id_rsa|id_ed25519)$' -or
        $_ -match '\.(exe|msi|zip|7z|log)$'
    }
    if ($risky) { $risky | ForEach-Object { Bad "暂存区混进不该提交的文件：$_" } }
    else { Ok "暂存区无构建产物 / 凭据文件 / 安装包（$($staged.Count) 个文件）" }
}

Write-Host "`n== 5. 暂存内容里的明文密钥 =="
$patterns = @{
    '硬编码密码字段' = 'password\s*[:=]\s*[''"][^''"]{3,}[''"]'
    '连接串带口令'   = '(postgres|postgresql|mysql|mongodb|redis)://[^:\s/]+:[^@\s/]+@'
    'GitHub token'   = '(gho_|ghp_|ghs_|github_pat_)[A-Za-z0-9_]{20,}'
    'GitLab token'   = 'glpat-[A-Za-z0-9_\-]{15,}'
    '云厂商 AK'      = 'AKIA[0-9A-Z]{16}'
    'OpenAI 风格 key'= '\bsk-[A-Za-z0-9]{20,}'
    '私钥块'         = 'BEGIN (RSA |OPENSSH |EC |PGP )?PRIVATE KEY'
    'Bearer 字面量'  = 'Authorization\s*:\s*[''"]Bearer\s+[A-Za-z0-9._\-]{15,}'
}
$diff = git diff --cached -U0
if (-not $diff) { Ok "无暂存改动可扫" }
else {
    $added = $diff | Where-Object { $_ -match '^\+' -and $_ -notmatch '^\+\+\+' }
    foreach ($name in $patterns.Keys) {
        $hits = $added | Where-Object { $_ -match $patterns[$name] }
        if ($hits) {
            Bad "疑似$name（$($hits.Count) 处），确认后改走环境变量或 local-config.json"
            $hits | Select-Object -First 3 | ForEach-Object { Write-Host "      $($_.Trim())" -ForegroundColor DarkYellow }
        } else { Ok "无$name" }
    }
}

Write-Host "`n== 6. 暂存体量 =="
$big = git diff --cached --name-only --diff-filter=ACM | Where-Object { Test-Path -LiteralPath $_ } | ForEach-Object {
    $size = (Get-Item -LiteralPath $_).Length
    if ($size -gt 5MB) { [pscustomobject]@{ Path = $_; MB = [math]::Round($size / 1MB, 1) } }
}
if ($big) { $big | ForEach-Object { Bad "大文件 $($_.Path)（$($_.MB)MB），考虑不入库" } }
else { Ok "无 >5MB 的文件" }

Write-Host "`n== 7. 脱敏：真实标识与内部信息 =="
# 公开仓库里不允许出现真实账号标识、本机路径、真实会话名/同事名
$ids = @{
    '飞书 open_id'   = 'ou_[0-9a-f]{20,}'
    '飞书 chat_id'   = 'oc_[0-9a-f]{20,}'
    '飞书 union_id'  = 'on_[0-9a-f]{20,}'
    'tenant_key'     = 'tenant_key\s*[:=]\s*[''"]?[0-9a-zA-Z]{8,}'
    '本机用户名路径' = 'Users[\\/][A-Za-z0-9._-]+[\\/]'
    '手机号'         = '(?<!\d)1[3-9]\d{9}(?!\d)'
}
if (-not $added) { Ok "无暂存改动可扫（脱敏）" }
else {
    foreach ($name in $ids.Keys) {
        $hits = $added | Where-Object { $_ -match $ids[$name] }
        if ($hits) {
            Bad "疑似真实$name（$($hits.Count) 处），换成占位符再提交"
            $hits | Select-Object -First 3 | ForEach-Object { Write-Host "      $($_.Trim())" -ForegroundColor DarkYellow }
        } else { Ok "无真实$name" }
    }

    # 来源标签里常带真实群名和同事姓名，机器判不了，只能提示人工过一遍
    $labels = $added | Where-Object { $_ -match '飞书\s*·\s*\S' } | Select-Object -First 5
    if ($labels) {
        Warn "发现 $($labels.Count)+ 处「飞书 · xxx」形式文本，确认群名/姓名已换成示例（如 某项目对接群 / 张三）"
        $labels | ForEach-Object { Write-Host "      $($_.Trim())" -ForegroundColor DarkYellow }
    }
}

Write-Host ""
if ($fail -eq 0) { Write-Host "全部通过，可以提交。" -ForegroundColor Green; exit 0 }
Write-Host "有 $fail 项不通过，先修再提交。" -ForegroundColor Red
exit 1
