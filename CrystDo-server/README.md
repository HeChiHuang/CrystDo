# CrystDo-server

CrystDo 的 Go 后端。设计见 [CrystDo-One/backend](../CrystDo-One/backend/)：
[01-architecture](../CrystDo-One/backend/01-architecture.md) ·
[02-database](../CrystDo-One/backend/02-database.md) ·
[03-auth](../CrystDo-One/backend/03-auth.md)

当前进度：**M0 进行中** —— 骨架、数据库迁移、登录系统已完成；`/library` 读写还没写。

## 工具链

Go 装在**工作区里**，不依赖系统 PATH：

```powershell
C:\CrystDo\.tools\go.cmd version     # go1.27.4 windows/amd64
```

`go.cmd` 把 `GOROOT / GOPATH / GOMODCACHE / GOCACHE / GOTMPDIR / GOPROXY` 全指到 `C:\CrystDo\.tools\` 下，
所有缓存都在工作区内，删掉 `.tools` 就等于卸载干净。

## 跑起来

第一次先准备数据库，见 [docs/local-mysql.md](docs/local-mysql.md)（Docker + MySQL 8.0，端口 3307）。

```powershell
cd C:\CrystDo\CrystDo-server

# 1. 环境变量（复制 .env.example 改掉）
$env:CRYSTDO_DB_DSN       = 'crystdo:密码@tcp(127.0.0.1:3307)/crystdo?parseTime=true&loc=UTC&charset=utf8mb4'
$env:CRYSTDO_JWT_SECRET   = '至少32字节的随机串'

# 2. 建账号（密码从标准输入读，避免进命令历史）
'你的密码' | .\bin\crystdo-api.exe createuser --handle huangfu --password-stdin

# 3. 起服务
C:\CrystDo\.tools\go.cmd build -o bin\crystdo-api.exe .\cmd\api
.\bin\crystdo-api.exe serve
```

默认监听 `127.0.0.1:8787`。

```powershell
curl.exe http://127.0.0.1:8787/api/v1/healthz
# {"status":"ok"}
```

## 子命令

| 命令 | 说明 |
| --- | --- |
| `crystdo-api serve` | 启动 HTTP 服务（默认） |
| `crystdo-api createuser --handle <名> --display-name <显示名> --password-stdin` | 创建账号 |
| `crystdo-api passwd --handle <名> --password-stdin` | 重置密码 |
| `crystdo-api version` | 版本号 |

## 配置

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `CRYSTDO_ADDR` | `127.0.0.1:8787` | 监听地址 |
| `CRYSTDO_LOG_LEVEL` | `info` | `debug` / `info` / `warn` / `error` |
| `CRYSTDO_DB_DSN` | 必填 | 必须带 `parseTime=true`，端口 3307 |
| `CRYSTDO_JWT_SECRET` | 必填 | ≥ 32 字节，启动时校验 |
| `CRYSTDO_JWT_SECRET_PREVIOUS` | 空 | 密钥轮换过渡期用来验旧 token |
| `CRYSTDO_ACCESS_TTL` | `15m` | access token 有效期 |
| `CRYSTDO_REFRESH_TTL` | `720h` | refresh token 有效期（30 天滑动） |
| `CRYSTDO_MASTER_KEY` | 空 | 32 字节 base64，加密用户的 API Key；为空时 `/api/v1/llm/*` 不注册 |
| `CRYSTDO_LLM_TIMEOUT` | `120s` | 调模型接口的超时 |
| `CRYSTDO_CODETOP_BASE` | `https://codetop.cc` | 题源根地址；自建镜像时改这里 |

## 接口

| 方法 | 路径 | 鉴权 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/v1/healthz` | 无 | 存活检查 |
| GET | `/api/v1/version` | 无 | 版本号 |
| POST | `/api/v1/auth/login` | 无 | `{handle,password}` → access + refresh |
| POST | `/api/v1/auth/refresh` | 无 | `{refresh_token}` → 新的一对（旋转） |
| POST | `/api/v1/auth/logout` | 无 | `{refresh_token}`，204 |
| POST | `/api/v1/auth/logout-all` | Bearer | 撤销全部设备 |
| GET | `/api/v1/auth/me` | Bearer | 当前用户 |
| POST | `/api/v1/auth/password` | Bearer | `{old_password,new_password}` |

### 模型（LLM）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/v1/llm/providers` | 列表，**只返回 `key_hint` 掩码** |
| POST | `/api/v1/llm/providers` | `{name, base_url, model, api_key, is_default}` |
| PUT | `/api/v1/llm/providers/{id}` | 同上；`api_key` 留空表示保持原值 |
| DELETE | `/api/v1/llm/providers/{id}` | 204；删默认项会自动顺位提一个 |
| POST | `/api/v1/llm/providers/{id}/test` | 发一次最小请求验证 key / 模型 |
| POST | `/api/v1/llm/chat` | `{provider_id?, messages, temperature?, max_tokens?, json?}` |
| POST | `/api/v1/diagrams/generate` | `{title, content, feedback?, previous_spec?}` → `{spec}` |
| GET | `/api/v1/library` | 整库快照 `{library_version, sections, contents}` |
| PUT | `/api/v1/library` | 整库覆盖 `{base_version, sections, contents}`；409 = 版本冲突 |

key 用 AES-256-GCM 加密后存库（`api_key_enc`），主密钥在 `CRYSTDO_MASTER_KEY`；
客户端永远拿不到明文。

### 题源（CodeTop）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/v1/codetop/search?q=` | 后端代理搜索，10 分钟缓存；上游故障返回 502 `codetop_unavailable` |
| GET | `/api/v1/codetop/mastery` | 我标记过的题 |
| PUT | `/api/v1/codetop/mastery/{questionID}` | 幂等标记 `{leetcode_no, title, difficulty, mastery}` |
| DELETE | `/api/v1/codetop/mastery/{questionID}` | 204 |

`mastery` 取 `todo`（未开始）/ `learning`（在学）/ `review`（待复习）/ `mastered`（已掌握）。
只存标记与题号快照，不存题干——见 [08-codetop.md](../CrystDo-One/product/08-codetop.md)。

```powershell
# 生成一个主密钥
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

错误统一 `{"error":{"code","message","details"}}`，`code` 取值：
`invalid_credentials`、`too_many_attempts`、`token_expired`、`token_reused`、
`unauthorized`、`user_disabled`、`invalid_argument`、`codetop_unavailable`、`internal`。

## 目录

```
cmd/api/               入口：子命令、配置、日志、HTTP 服务、优雅退出
internal/auth/         密码（bcrypt）、JWT、refresh token、限流、登录用例
internal/config/       环境变量 → Config
internal/httpapi/      router、中间件（request_id / 日志 / recover / 鉴权）、错误响应
internal/store/        MySQL 连接池 + users / refresh_tokens 仓储
migrations/            goose 迁移（0001 建表、0002 登录）
docs/local-mysql.md    Docker 起 MySQL 的完整步骤
```

## 测试

```powershell
C:\CrystDo\.tools\go.cmd test ./...
```

`internal/auth` 有 11 个单测，覆盖密码、JWT（含 alg=none、过期、旧密钥）、
登录限流、refresh 旋转与复用检测、登出、改密码。

## 下一步（M0 剩余）

1. `GET /api/v1/library`：拼树 + 正文 + `ETag: library_version`
2. `PUT /api/v1/library`：事务内差分 + `If-Match` 校验，冲突返回 409
3. 前端 `storage.ts` 接 `VITE_API_BASE`，跑通"桌面端改一篇 → 网页端刷新可见"
4. 桌面端「设置 → 模型」界面 + 保存时的 key 迁移（本地 → 后端）
