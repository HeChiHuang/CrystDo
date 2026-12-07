# CrystDo 一键启动（Windows PowerShell）
# 用法：powershell -ExecutionPolicy Bypass -File .\scripts\quickstart.ps1
param(
  [switch]$CheckOnly,
  [switch]$SkipMigrate,
  [switch]$SkipUser,
  [switch]$SkipFrontend,
  [switch]$NewUser
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

function Info($message) { Write-Host "[quickstart] $message" -ForegroundColor Cyan }
function Warn($message) { Write-Host "[quickstart] $message" -ForegroundColor Yellow }
function Fail($message) { Write-Host "[quickstart] $message" -ForegroundColor Red; exit 1 }
function HasCommand($name) { return [bool](Get-Command $name -ErrorAction SilentlyContinue) }

# ---------- 1. 环境检查 ----------
Info '检查环境…'
if (-not (HasCommand 'docker')) { Fail '找不到 docker，请先安装 Docker Desktop' }
docker info *> $null
if ($LASTEXITCODE -ne 0) { Fail 'Docker 没有运行，请先启动 Docker Desktop' }
if (-not (HasCommand 'go')) { Fail '找不到 go，请安装 Go 1.22+ 并加入 PATH' }
if (-not (HasCommand 'node')) { Fail '找不到 node，请安装 Node.js 20+' }
Info ("docker / {0} / node {1} 就绪" -f ((go version) -join ' '), (node --version))

if ($CheckOnly) {
  Info '仅检查模式，退出。'
  exit 0
}

# ---------- 2. .env ----------
$envFile = Join-Path $root '.env'
$envExisted = Test-Path $envFile
if (-not $envExisted) {
  Copy-Item (Join-Path $root '.env.example') $envFile
  Info '已从 .env.example 生成 .env'
}

$config = @{}
Get-Content $envFile | ForEach-Object {
  if ($_ -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$') {
    $config[$Matches[1]] = $Matches[2].Trim()
  }
}

function Add-EnvLine($key, $value) {
  Add-Content -Path $envFile -Value ("{0}={1}" -f $key, $value)
  $script:config[$key] = $value
}

$mysqlDatabase = $config['MYSQL_DATABASE']
if (-not $config['CRYSTDO_DB_DSN'] -or $config['CRYSTDO_DB_DSN'] -like '*change-me*') {
  $dsn = "{0}:{1}@tcp(127.0.0.1:3307)/{2}?parseTime=true&charset=utf8mb4" -f $config['MYSQL_USER'], $config['MYSQL_PASSWORD'], $mysqlDatabase
  Add-EnvLine 'CRYSTDO_DB_DSN' $dsn
}

# ---------- 3. MySQL ----------
Info '启动 MySQL（docker compose）…'
docker compose up -d mysql | Out-Null
if ($LASTEXITCODE -ne 0) { Fail 'docker compose up 失败' }

$healthy = $false
for ($i = 0; $i -lt 60; $i++) {
  $status = docker inspect -f '{{.State.Health.Status}}' crystdo-mysql 2>$null
  if ($status -eq 'healthy') { $healthy = $true; break }
  Start-Sleep -Seconds 2
}
if (-not $healthy) { Fail 'MySQL 在 2 分钟内没有就绪，执行 docker logs crystdo-mysql 看看' }
Info 'MySQL 已就绪（127.0.0.1:3307）'

# ---------- 4. 密钥（已有数据时绝不重新生成） ----------
$needsJwt = (-not $config['CRYSTDO_JWT_SECRET']) -or ($config['CRYSTDO_JWT_SECRET'] -like 'please-change-me*')
$needsMaster = -not $config['CRYSTDO_MASTER_KEY']

if ($needsJwt -or $needsMaster) {
  $userCount = 0
  try {
    $rootPwd = $config['MYSQL_ROOT_PASSWORD']
    $raw = & docker exec crystdo-mysql mysql -uroot "-p$rootPwd" -N -B -e "select count(*) from $mysqlDatabase.users" 2>$null
    if ($raw) { $userCount = [int](($raw | Select-Object -First 1).ToString().Trim()) }
  } catch {
    $userCount = 0
  }

  if ($userCount -gt 0) {
    Fail @'
数据库里已经有账号，但 .env 缺少密钥。
不要重新生成！主密钥变了，已保存的模型 API Key 会解不开。
请把原来的 CRYSTDO_JWT_SECRET / CRYSTDO_MASTER_KEY 填回 .env 再运行。
'@
  }

  if ($needsJwt) {
    $secret = node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
    Add-EnvLine 'CRYSTDO_JWT_SECRET' $secret
    Info '已生成 CRYSTDO_JWT_SECRET'
  }
  if ($needsMaster) {
    $master = node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
    Add-EnvLine 'CRYSTDO_MASTER_KEY' $master
    Info '已生成 CRYSTDO_MASTER_KEY'
  }
}

$dsn = $config['CRYSTDO_DB_DSN']
$env:CRYSTDO_DB_DSN = $dsn
$env:CRYSTDO_JWT_SECRET = $config['CRYSTDO_JWT_SECRET']
$env:CRYSTDO_MASTER_KEY = $config['CRYSTDO_MASTER_KEY']
if ($config['CRYSTDO_ADDR']) { $env:CRYSTDO_ADDR = $config['CRYSTDO_ADDR'] }

# ---------- 5. 迁移 ----------
if (-not $SkipMigrate) {
  $goose = (Get-Command goose -ErrorAction SilentlyContinue).Source
  if (-not $goose) {
    $candidate = Join-Path (go env GOPATH).Trim() 'bin\goose.exe'
    if (Test-Path $candidate) { $goose = $candidate }
  }
  if (-not $goose) {
    Warn '没有 goose，尝试 go install（需要网络）…'
    go install github.com/pressly/goose/v3/cmd/goose@v3.24.0
    if ($LASTEXITCODE -ne 0) { Fail 'goose 安装失败，可手动安装后重试，或加 -SkipMigrate' }
    $goose = Join-Path (go env GOPATH).Trim() 'bin\goose.exe'
  }
  Info '执行数据库迁移…'
  & $goose -dir (Join-Path $root 'CrystDo-server\migrations') mysql $dsn up
  if ($LASTEXITCODE -ne 0) { Fail '迁移失败' }
  Info '迁移完成'
}

# ---------- 6. 账号 ----------
$serverDir = Join-Path $root 'CrystDo-server'
# 用 go run 启动，避免把 exe 写进仓库目录（某些机器会拦）
function Invoke-Api { param([string[]]$ApiArgs) Push-Location $serverDir; & go run .\cmd\api @ApiArgs; $code = $LASTEXITCODE; Pop-Location; return $code }

if (-not $SkipUser) {
  $handle = $env:CRYSTDO_HANDLE
  $password = $env:CRYSTDO_PASSWORD
  if (-not $handle -and -not $NewUser) {
    $handle = Read-Host '创建账号（直接回车跳过，之后可用 createuser 再建）'
  }
  if ($handle) {
    if (-not $password) {
      $secure = Read-Host "账号 $handle 的密码" -AsSecureString
      $password = [Runtime.InteropServices.Marshal]::PtrToStringAuto(
        [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
      )
    }
    Info "创建账号 $handle …"
    Push-Location $serverDir
    $password | & go run .\cmd\api createuser --handle $handle --password-stdin
    $createCode = $LASTEXITCODE
    Pop-Location
    if ($createCode -ne 0) { Warn '建号失败（可能已存在），继续启动' }
  }
}

# ---------- 7. 后端 ----------
$healthUrl = 'http://127.0.0.1:8787/api/v1/healthz'
$running = $false
try {
  Invoke-WebRequest $healthUrl -UseBasicParsing -TimeoutSec 2 | Out-Null
  $running = $true
} catch {
  $running = $false
}

if (-not $running) {
  Info '启动后端…'
  Start-Process -FilePath 'go' -ArgumentList 'run','./cmd/api','serve' -WorkingDirectory $serverDir -WindowStyle Minimized
  $ok = $false
  for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Seconds 1
    try {
      Invoke-WebRequest $healthUrl -UseBasicParsing -TimeoutSec 2 | Out-Null
      $ok = $true
      break
    } catch {}
  }
  if (-not $ok) { Fail '后端没有起来，检查端口 8787 是否被占用' }
}
Info '后端已就绪：http://127.0.0.1:8787'

# ---------- 8. 前端 ----------
if (-not $SkipFrontend) {
  $desktop = Join-Path $root 'CrystDo-frontend-desktop'
  if (-not (Test-Path (Join-Path $desktop 'node_modules'))) {
    Info '安装前端依赖（首次会比较慢）…'
    Push-Location $desktop
    npm install
    $npmCode = $LASTEXITCODE
    Pop-Location
    if ($npmCode -ne 0) { Fail 'npm install 失败' }
  }
  Info '启动桌面端…'
  Push-Location $desktop
  npm run start
  Pop-Location
} else {
  Info '已跳过前端。启动方式：cd CrystDo-frontend-desktop; npm install; npm run start'
}

Info '完成。'
