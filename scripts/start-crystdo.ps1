# CrystDo 启动器：Docker → MySQL → 后端 → 桌面端
$ErrorActionPreference = 'SilentlyContinue'
$root = Split-Path -Parent $PSScriptRoot
$envFile = Join-Path $root '.env'

function Log($message) {
  Write-Host "[crystdo] $message"
}

# 1. .env
$config = @{}
if (Test-Path $envFile) {
  Get-Content $envFile | ForEach-Object {
    if ($_ -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$') {
      $config[$Matches[1]] = $Matches[2].Trim()
    }
  }
}

# 2. Docker
docker info *> $null
if ($LASTEXITCODE -ne 0) {
  Log '启动 Docker Desktop…'
  Start-Process 'C:\Program Files\Docker\Docker\Docker Desktop.exe'
  for ($i = 0; $i -lt 40; $i++) {
    Start-Sleep -Seconds 5
    docker info *> $null
    if ($LASTEXITCODE -eq 0) { break }
  }
}
if ($LASTEXITCODE -ne 0) { Log 'Docker 没有就绪，退出'; exit 1 }

# 3. MySQL
docker inspect -f '{{.State.Health.Status}}' crystdo-mysql 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) {
  Log '启动 MySQL 容器…'
  docker start crystdo-mysql *> $null
}
for ($i = 0; $i -lt 30; $i++) {
  $status = docker inspect -f '{{.State.Health.Status}}' crystdo-mysql 2>$null
  if ($status -eq 'healthy') { break }
  Start-Sleep -Seconds 2
}

# 4. 后端
$health = 'http://127.0.0.1:8787/api/v1/healthz'
$backend = Join-Path $root '.tools\build\crystdo-api.exe'
if (-not (Test-Path $backend)) { $backend = Join-Path $root 'CrystDo-server\bin\crystdo-api.exe' }

$up = $false
try { Invoke-WebRequest $health -UseBasicParsing -TimeoutSec 2 | Out-Null; $up = $true } catch {}

if (-not $up) {
  if (Test-Path $backend) {
    $env:CRYSTDO_DB_DSN = $config['CRYSTDO_DB_DSN']
    $env:CRYSTDO_JWT_SECRET = $config['CRYSTDO_JWT_SECRET']
    $env:CRYSTDO_MASTER_KEY = $config['CRYSTDO_MASTER_KEY']
    $env:CRYSTDO_ADDR = '127.0.0.1:8787'
    Log '启动后端…'
    Start-Process -FilePath $backend -ArgumentList 'serve' -WorkingDirectory (Join-Path $root 'CrystDo-server') -WindowStyle Hidden
  } else {
    Log '找不到后端二进制，请先运行 scripts\quickstart.ps1'
    exit 1
  }
  for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Seconds 1
    try { Invoke-WebRequest $health -UseBasicParsing -TimeoutSec 2 | Out-Null; break } catch {}
  }
}

# 5. 桌面端
$desktop = Join-Path $root 'CrystDo-frontend-desktop'
$electron = Join-Path $desktop 'vendor\electron\electron.exe'
$profile = Join-Path $desktop '.electron-profile'
Remove-Item (Join-Path $profile 'SingletonLock'), (Join-Path $profile 'SingletonSocket'), (Join-Path $profile 'SingletonCookie') -Force

if (Test-Path $electron) {
  Log '启动 CrystDo…'
  $env:ELECTRON_RUN_AS_NODE = $null
  Start-Process -FilePath $electron -ArgumentList '--no-sandbox', "--user-data-dir=$profile", '.' -WorkingDirectory $desktop
} else {
  Log '找不到 Electron，回退到 npm run start'
  Start-Process -FilePath 'npm.cmd' -ArgumentList 'run', 'start' -WorkingDirectory $desktop
}
