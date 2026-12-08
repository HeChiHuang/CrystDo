# 构建手机端并发布到 GitHub Pages（gh-pages 分支）
#
# 用法（在仓库根目录，二选一）：
#   powershell -ExecutionPolicy Bypass -File .\scripts\deploy-pages.ps1
#   powershell -Command "Set-ExecutionPolicy -Scope Process Bypass -Force; .\scripts\deploy-pages.ps1"
#
# 首次使用前，仓库要开一次 Pages：
#   GitHub → Settings → Pages → Source 选 "Deploy from a branch"
#   → Branch 选 gh-pages / (root) → Save
#
# 之后每次改完代码跑这个脚本，等 1 分钟左右手机上重新打开就是新版。

$ErrorActionPreference = 'Continue'

$root = Split-Path -Parent $PSScriptRoot
$mobile = Join-Path $root 'CrystDo-frontend-mobile'
$dist = Join-Path $mobile 'dist'
$gitDir = Join-Path $root '.git'
$pagesIndex = Join-Path $root '.pages-index'

if (-not (Test-Path (Join-Path $gitDir 'HEAD'))) {
  Write-Host "在 $root 下没找到 .git，请把脚本放在仓库里运行" -ForegroundColor Red
  exit 1
}

# 1. 以子路径方式构建（GitHub Pages 站点挂在 /CrystDo/ 下）
Write-Host '==> 构建 (base=/CrystDo/)' -ForegroundColor Cyan
Push-Location $mobile
try {
  $env:VITE_BASE = '/CrystDo/'
  & npm run build 2>&1 | ForEach-Object { Write-Host $_ }
  $code = $LASTEXITCODE
  Remove-Item Env:\VITE_BASE -ErrorAction SilentlyContinue
  if ($code -ne 0) { throw '构建失败，中止发布' }
} finally {
  Remove-Item Env:\VITE_BASE -ErrorAction SilentlyContinue
  Pop-Location
}

# 2. 兜底检查：资源路径必须是 /CrystDo/ 开头，否则 Pages 上会白屏
$indexHtml = Get-Content (Join-Path $dist 'index.html') -Raw
if ($indexHtml -notmatch '/CrystDo/assets/') {
  throw '构建产物不是 /CrystDo/ 路径，检查 VITE_BASE 是否生效'
}

# 3. .nojekyll：别让 GitHub Pages 走 Jekyll 处理
New-Item -ItemType File -Path (Join-Path $dist '.nojekyll') -Force | Out-Null

# 4. 用独立的 index 生成一棵只含 dist 内容的树，不碰当前工作区
Write-Host '==> 生成 gh-pages 提交' -ForegroundColor Cyan
Remove-Item $pagesIndex -Force -ErrorAction SilentlyContinue
$env:GIT_INDEX_FILE = $pagesIndex

Push-Location $dist
try {
  & git -c core.autocrlf=false --git-dir="$gitDir" --work-tree="$dist" add -A -- . 2>&1 | ForEach-Object { Write-Host $_ }
  if ($LASTEXITCODE -ne 0) { throw 'git add 失败' }
  $tree = & git --git-dir="$gitDir" --work-tree="$dist" write-tree
  if ($LASTEXITCODE -ne 0) { throw 'git write-tree 失败' }
} finally {
  Remove-Item Env:\GIT_INDEX_FILE -ErrorAction SilentlyContinue
  Pop-Location
}
Remove-Item $pagesIndex -Force -ErrorAction SilentlyContinue

$stamp = Get-Date -Format 'yyyy-MM-dd HH:mm'
$authorName = (& git -C $root config user.name)
$authorEmail = (& git -C $root config user.email)
$env:GIT_AUTHOR_NAME = $authorName
$env:GIT_AUTHOR_EMAIL = $authorEmail
$env:GIT_COMMITTER_NAME = $authorName
$env:GIT_COMMITTER_EMAIL = $authorEmail

$commit = (& git --git-dir="$gitDir" commit-tree $tree -m "deploy: 手机端 PWA $stamp")
if ($LASTEXITCODE -ne 0) { throw 'git commit-tree 失败' }

# 5. 强推 gh-pages（这个分支只存构建产物，历史不重要）
Write-Host '==> 推送到 gh-pages' -ForegroundColor Cyan
& git -C $root push -f origin "${commit}:refs/heads/gh-pages" 2>&1 | ForEach-Object { Write-Host $_ }
if ($LASTEXITCODE -ne 0) { throw '推送失败' }

Write-Host ''
Write-Host '发布完成。等 1 分钟左右，手机重新打开应用即可拿到新版。' -ForegroundColor Green
Write-Host '地址：https://hechihuang.github.io/CrystDo/'
