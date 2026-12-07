#!/usr/bin/env bash
# CrystDo 一键启动（macOS / Linux）
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

CHECK_ONLY=0
SKIP_MIGRATE=0
SKIP_USER=0
SKIP_FRONTEND=0
for arg in "$@"; do
  case "$arg" in
    --check-only) CHECK_ONLY=1 ;;
    --skip-migrate) SKIP_MIGRATE=1 ;;
    --skip-user) SKIP_USER=1 ;;
    --skip-frontend) SKIP_FRONTEND=1 ;;
    *) echo "未知参数：$arg"; exit 1 ;;
  esac
done

info() { printf '\033[36m[quickstart] %s\033[0m\n' "$*"; }
warn() { printf '\033[33m[quickstart] %s\033[0m\n' "$*"; }
fail() { printf '\033[31m[quickstart] %s\033[0m\n' "$*"; exit 1; }

# 1. 环境检查
info '检查环境…'
for cmd in docker go node; do
  command -v "$cmd" >/dev/null 2>&1 || fail "找不到 $cmd"
done
docker info >/dev/null 2>&1 || fail 'Docker 没有运行'
info "docker / $(go version) / node $(node --version)"

[ "$CHECK_ONLY" = 1 ] && { info '仅检查模式'; exit 0; }

# 2. .env
ENV_FILE="$ROOT/.env"
[ -f "$ENV_FILE" ] || { cp "$ROOT/.env.example" "$ENV_FILE"; info '已从 .env.example 生成 .env'; }

get_env() { grep -E "^$1=" "$ENV_FILE" | tail -n1 | cut -d= -f2- || true; }
add_env() { printf '%s=%s\n' "$1" "$2" >> "$ENV_FILE"; }

JWT="$(get_env CRYSTDO_JWT_SECRET)"
if [ -z "$JWT" ] || [[ "$JWT" == please-change-me* ]]; then
  JWT="$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")"
  add_env CRYSTDO_JWT_SECRET "$JWT"
  info '已生成 CRYSTDO_JWT_SECRET'
fi
MASTER="$(get_env CRYSTDO_MASTER_KEY)"
if [ -z "$MASTER" ]; then
  MASTER="$(node -e "console.log(require('crypto').randomBytes(32).toString('base64'))")"
  add_env CRYSTDO_MASTER_KEY "$MASTER"
  info '已生成 CRYSTDO_MASTER_KEY'
fi

DSN="$(get_env CRYSTDO_DB_DSN)"
if [ -z "$DSN" ] || [[ "$DSN" == *change-me* ]]; then
  DSN="$(get_env MYSQL_USER):$(get_env MYSQL_PASSWORD)@tcp(127.0.0.1:3307)/$(get_env MYSQL_DATABASE)?parseTime=true&charset=utf8mb4"
  add_env CRYSTDO_DB_DSN "$DSN"
fi

export CRYSTDO_DB_DSN="$DSN"
export CRYSTDO_JWT_SECRET="$JWT"
export CRYSTDO_MASTER_KEY="$MASTER"
export CRYSTDO_ADDR="$(get_env CRYSTDO_ADDR)"

# 3. MySQL
info '启动 MySQL（docker compose）…'
docker compose up -d mysql >/dev/null
for _ in $(seq 1 60); do
  status="$(docker inspect -f '{{.State.Health.Status}}' crystdo-mysql 2>/dev/null || true)"
  [ "$status" = 'healthy' ] && break
  sleep 2
done
[ "$(docker inspect -f '{{.State.Health.Status}}' crystdo-mysql)" = 'healthy' ] || fail 'MySQL 没有就绪'
info 'MySQL 已就绪（127.0.0.1:3307）'

# 4. 迁移
if [ "$SKIP_MIGRATE" = 0 ]; then
  GOOSE="$(command -v goose || true)"
  [ -n "$GOOSE" ] || GOOSE="$(go env GOPATH)/bin/goose"
  if [ ! -x "$GOOSE" ]; then
    warn '没有 goose，尝试 go install…'
    go install github.com/pressly/goose/v3/cmd/goose@v3.24.0
    GOOSE="$(go env GOPATH)/bin/goose"
  fi
  info '执行数据库迁移…'
  "$GOOSE" -dir "$ROOT/CrystDo-server/migrations" mysql "$DSN" up
fi

# 5. 账号
if [ "$SKIP_USER" = 0 ]; then
  API_DIR="$ROOT/CrystDo-server"
  HANDLE="${CRYSTDO_HANDLE:-}"
  PASSWORD="${CRYSTDO_PASSWORD:-}"
  if [ -z "$HANDLE" ]; then
    read -r -p '创建账号（直接回车跳过）: ' HANDLE || true
  fi
  if [ -n "$HANDLE" ]; then
    if [ -z "$PASSWORD" ]; then
      read -r -s -p "账号 $HANDLE 的密码: " PASSWORD
      echo
    fi
    (cd "$API_DIR" && printf '%s' "$PASSWORD" | go run ./cmd/api createuser --handle "$HANDLE" --password-stdin) || warn '建号失败（可能已存在）'
  fi
fi

# 6. 后端
HEALTH='http://127.0.0.1:8787/api/v1/healthz'
if ! curl -fsS "$HEALTH" >/dev/null 2>&1; then
  info '启动后端…'
  (cd "$API_DIR" && go run ./cmd/api serve >/tmp/crystdo-api.log 2>&1 &)
  for _ in $(seq 1 30); do
    curl -fsS "$HEALTH" >/dev/null 2>&1 && break
    sleep 1
  done
  curl -fsS "$HEALTH" >/dev/null 2>&1 || fail '后端没有起来，看 /tmp/crystdo-api.log'
fi
info '后端已就绪：http://127.0.0.1:8787'

# 7. 前端
if [ "$SKIP_FRONTEND" = 0 ]; then
  cd "$ROOT/CrystDo-frontend-desktop"
  [ -d node_modules ] || { info '安装前端依赖…'; npm install; }
  info '启动桌面端…'
  npm run start
else
  info '已跳过前端。启动方式：cd CrystDo-frontend-desktop && npm install && npm run start'
fi
