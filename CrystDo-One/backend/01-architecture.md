# 后端总体架构

> 状态：M0 进行中（骨架 + 登录已完成，`/library` 待做）
> 数据库设计见 [02-database.md](02-database.md)，登录细节见 [03-auth.md](03-auth.md)

## 1. 定位

CrystDo 是自用的学习库，数据是"分区 → 无限层目录 → Markdown 文档"的一棵树。
桌面端现在把整棵树存在本地 `data/library.json`，网页版存在 localStorage。

后端只解决一件事：**让两个前端读写同一份数据**，顺便为将来的多设备、搜索、导入留出位置。

## 2. 范围

### 做

- 单实例 Go 服务 + MySQL，单用户（表结构支持多用户，但不开注册入口）
- 快照式整库同步（`GET/PUT /library`），冲突用版本号拦
- 登录（JWT + refresh）、限流、软删除
- 结构化日志、健康检查、优雅退出

### 不做（至少现在）

| 不做 | 原因 |
| --- | --- |
| Redis / 消息队列 / 微服务 | 单用户量级用不上，多一层就多一类故障 |
| ORM | SQL 简单，`database/sql` 足够，排查不用猜 |
| 对象存储 | 正文放 MySQL 足够；附件需求出现再上 |
| 全文搜索 | 先跑通读写；M3 用 MySQL `FULLTEXT ... WITH PARSER ngram` |
| 多租户 / 权限模型 | 自用；表里留了 `user_id`，以后加注册不迁移 |

## 3. 分层

```
HTTP 请求
   │
   ▼
httpapi   路由、鉴权、解析/序列化、错误码映射      ← 不写业务判断
   │
   ▼
service   用例：快照差分、移动校验、冲突处理        ← 纯 Go，可单测
   │
   ▼
store     SQL：一个实体一个文件，不跨表拼装         ← 只认 time.Time / 原始类型
   │
   ▼
MySQL
```

三条纪律：

1. **httpapi 不碰 SQL**，也不做"能不能移动"这类判断。
2. **service 不碰 `*http.Request`**，只收领域参数，方便测试和复用。
3. **store 不做业务校验**，返回 `ErrNotFound` 之类的领域错误，由 service 翻译。

## 4. 请求链路（以登录为例）

```
POST /api/v1/auth/login
  → withRequestID：生成/透传 X-Request-Id
  → withRecover：兜 panic
  → withLogging：记录方法/路径/状态/耗时
  → handleLogin
      → decodeJSON（限制 1 MB，拒绝未知字段）
      → clientIP / User-Agent
      → service.Login
          → limiter.Allow（账号 + IP 双键）
          → users.ByHandle → bcrypt 比对
          → signer.Sign（HS256，15 分钟）
          → sessions.Create（refresh token 哈希入库）
      → writeJSON（Cache-Control: no-store）
```

错误统一 `{"error":{"code","message","details"}}`，`code` 是稳定契约，`message` 只给人看。

## 5. 同步模型

### M0：快照（已实现）

```
客户端启动 → GET /library
  └─ 200 → { library_version, sections, contents }，覆盖本地

编辑保存 → PUT /library { base_version, sections, contents }
  ├─ 200 → 返回新 library_version
  ├─ 400 → 库结构不合法（重复 id、类型错、正文超限）
  └─ 409 → version_conflict，details.library_version 是服务端当前版本
```

版本号走 **body 字段**而不是 `ETag`/`If-Match`：单客户端、无中间缓存，
body 更直白，`curl` 和测试都好写。`GET` 返回 `library_version`，`PUT` 带 `base_version`，
两者相等才接受。

`PUT /library` 是**事务内差分**，不删表重插：

1. `SELECT library_version … FOR UPDATE`，和 `base_version` 比对，不等就 409
2. 校验 id 归属（不能覆盖别人的节点）
3. 分区/节点 upsert，快照里没有的置 `deleted_at`（软删除）
4. 正文按 `body_hash` 更新；标签整组重建
5. `library_version + 1`，提交，返回新版本

软删除的节点会从 `GET` 里消失，但行和正文都留着——重新 PUT 回来时会 `deleted_at = NULL`
复活，正文不用重传。

### M2：增量

加 `changes(seq, entity, entity_id, op, created_at)` 表，客户端带 `?since=<seq>` 拉增量；
离线编辑进本地 outbox，联网后按序提交；正文冲突保留两份副本。

## 6. API 清单

### 已实现

| 方法 | 路径 | 鉴权 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/v1/healthz` | 无 | 存活 |
| GET | `/api/v1/version` | 无 | 版本号 |
| POST | `/api/v1/auth/login` | 无 | 登录 |
| POST | `/api/v1/auth/refresh` | 无 | 旋转刷新 |
| POST | `/api/v1/auth/logout` | 无 | 撤销当前 refresh |
| POST | `/api/v1/auth/logout-all` | Bearer | 撤销全部设备 |
| GET | `/api/v1/auth/me` | Bearer | 当前用户 |
| POST | `/api/v1/auth/password` | Bearer | 改密码 |
| GET | `/api/v1/llm/providers` | Bearer | 模型配置列表（key 只回掩码） |
| POST | `/api/v1/llm/providers` | Bearer | 新增；key 用 AES-256-GCM 加密入库 |
| PUT | `/api/v1/llm/providers/{id}` | Bearer | 更新；`api_key` 留空 = 保持原值 |
| DELETE | `/api/v1/llm/providers/{id}` | Bearer | 删除；默认项自动顺位 |
| POST | `/api/v1/llm/providers/{id}/test` | Bearer | 最小请求验证 key / 模型 |
| POST | `/api/v1/llm/chat` | Bearer | OpenAI 兼容补全，客户端不接触 key |
| POST | `/api/v1/diagrams/generate` | Bearer | 文档 → archify candidate JSON（prompt 在服务端） |
| GET | `/api/v1/library` | Bearer | 整库快照：`{library_version, sections, contents}` |
| PUT | `/api/v1/library` | Bearer | 整库覆盖：`{base_version, sections, contents}`；版本不符 409 |
| POST | `/api/v1/library/bootstrap` | Bearer | 空库首次导入内置文档；库非空返回 409 |
| GET / POST | `/api/v1/interview/sessions` | Bearer | 面试记录列表 / 新建 |
| GET | `/api/v1/interview/sessions/{id}` | Bearer | 会话 + 消息 + 报告 |
| POST | `/api/v1/interview/sessions/{id}/start` | Bearer | SSE：第一题 |
| POST | `/api/v1/interview/sessions/{id}/answer` | Bearer | SSE：评分 + 追问 |
| POST | `/api/v1/interview/sessions/{id}/help` | Bearer | SSE：不会求解答（讲解 + 一次追问，不计分） |
| POST | `/api/v1/interview/sessions/{id}/finish` | Bearer | SSE：生成报告并落库 |
| PUT | `/api/v1/interview/sessions/{id}/report` | Bearer | 编辑报告正文 + `report_data` |
| GET / POST | `/api/v1/plan/items` | Bearer | 学习计划按日期读 / 新增 |
| PUT / DELETE | `/api/v1/plan/items/{id}` | Bearer | 改完成态、删除 |
| GET / POST | `/api/v1/resumes` | Bearer | 简历列表 / 新建（本地优先，接口保留） |
| GET / PUT / DELETE | `/api/v1/resumes/{id}` | Bearer | 简历详情 / 更新 / 删除 |
| GET | `/api/v1/recall/questions` | Bearer | 题库列表（含掌握度） |
| GET / PUT | `/api/v1/recall/config` | Bearer | 追问深度、题库范围 |
| GET / PUT | `/api/v1/recall/notes/{id}` | Bearer | 单题笔记 |
| POST | `/api/v1/recall/sessions` | Bearer | 建练习会话；可传 `question_id` 指定题目 |
| GET | `/api/v1/recall/sessions/{id}` | Bearer | 会话 + 消息 + 当前题 |
| POST | `/api/v1/recall/sessions/{id}/ask` | Bearer | SSE：出题卡 |
| POST | `/api/v1/recall/sessions/{id}/answer` | Bearer | SSE：纠错 + 口述版 + 追问 |
| POST | `/api/v1/recall/sessions/{id}/mastery` | Bearer | 定档、排复习、下一题 |
| GET | `/metrics` | 无 | Prometheus 文本格式指标 |

### 后续

M1：`/sections`、`/nodes`（CRUD、move、软删除）、`/docs/{id}/content`、`/import`
M2：`/changes?since=`、`/auth/sessions`（设备列表）
M3：`/search?q=`、附件

## 6.5 LLM 与架构图生成（2026-12-05 新增）

用户自己填模型服务（DeepSeek / OpenAI 兼容 / Ollama），**key 只走服务端**。

### 6.5.1 分层

```
internal/llm/
  crypto.go     AES-256-GCM（主密钥来自 CRYSTDO_MASTER_KEY，32 字节 base64）
  provider.go   Provider / ProviderView / 校验 / 掩码
  client.go     OpenAI 兼容 /chat/completions（JSON 模式 + Ping）
  service.go    增删改查、默认 provider、解密后调模型
  generate.go   架构图 prompt + 解析 + 修复重试
internal/store/llm.go   SQL 仓储（默认项顺位在事务里）
internal/httpapi/llm.go 6 个接口 + 错误映射
internal/httpapi/diagrams.go  POST /diagrams/generate
```

### 6.5.2 关键决策

| 决策 | 原因 |
| --- | --- |
| key 用 AES-256-GCM 加密后存 `api_key_enc` | 库被拖走也解不开；主密钥不在库里 |
| 接口只回 `key_hint`（`sk-…cdef`） | 客户端永远拿不到明文，网页版也一样安全 |
| key 留空 = 不修改 | 编辑 provider 时不用重新粘贴 |
| 默认 provider 顺位 | 删掉默认项后自动提一个，避免"没有默认模型" |
| prompt 放后端 | 改措辞不用发客户端；网页版复用同一份 |
| 生成接口收整篇文档 | 后端还没实现 `/library`，文档内容由客户端传 |

### 6.5.3 生成链路

```
POST /diagrams/generate {title, content, feedback?, previous_spec?}
  → 拼 prompt → llm.Chat(JSON 模式, temp 0.2, max 4096)
  → 解析 + 最小校验（schema_version / diagram_type / components ≥ 3）
  → 失败带错误回问一次
  → 200 {spec}
```

渲染不在这里：客户端拿到 spec 后交给 archify（`validate` + `render`），
HTML 落在桌面端的 `data/diagrams/`。后端只负责"想画什么"，不碰"怎么画"。

### 6.5.4 错误码

| code | HTTP | 场景 |
| --- | --- | --- |
| `invalid_argument` | 400 | 字段校验失败（名称、base_url、key 长度、messages 空） |
| `no_provider` | 400 | 还没配模型 |
| `not_found` | 404 | provider 不存在或不属于该用户 |
| `upstream_error` | 502 | 模型服务返回非 2xx / 非 JSON / 超时 |
| `internal` | 500 | 其他 |

### 6.5.5 CORS

`internal/httpapi/cors.go` 对所有带 `Origin` 的请求回 `Access-Control-Allow-Origin: *`，
并对 `Access-Control-Request-Private-Network: true` 回 `Access-Control-Allow-Private-Network: true`。
鉴权用 Bearer 而非 Cookie，`*` 不引入 CSRF 风险。

### 6.6 整库边界（`/library`）

2026-12-06 定下的几条：

| 决定 | 原因 |
| --- | --- |
| 线上形状 = 前端 `AppData`（嵌套树 + contents 字典），去掉 `profile` | 本地文件原样上传即可迁移，前端零转换 |
| `profile` 不进来 | 它属于账号（`users` 表），走 `/auth/me`，避免两个写入口 |
| 版本号在 body：`base_version` → 409 | 单客户端、无缓存，比 `ETag`/`If-Match` 直白 |
| 消失的节点软删除 | 行和正文留着，重新 PUT 回来直接复活 |
| 服务端拍平 + 只读组装 | 数据库是关系型，前端是树，翻译只发生在服务端内部 |
| 严格拒绝未知字段 | 客户端字段写错能被立刻发现（`DisallowUnknownFields`） |
| 上限：分区 100、节点 2000、深度 8、单篇 1MB、整包 32MB | 防一次 PUT 把内存撑爆 |

## 7. 代码结构

```
CrystDo-server/
  cmd/api/               入口：子命令（serve/createuser/passwd/version）、配置、优雅退出
  internal/config/       env → Config
  internal/auth/         密码、JWT、refresh、限流、登录用例
  internal/library/      整库快照：类型、校验/拍平、用例
  internal/llm/          加解密、OpenAI 兼容客户端、provider 用例、架构图 prompt
  internal/idgen/        带前缀的随机 ID
  internal/httpapi/      router、中间件、CORS、handler、错误响应
  internal/store/        MySQL 连接池 + users / refresh_tokens / llm_providers / library 仓储
  migrations/            goose 迁移（0001 建表、0002 登录、0003 模型配置）
  docs/local-mysql.md    Docker 起 MySQL 的步骤
```

`internal/store` 目前实现了登录和 LLM 需要的表；`sections/nodes/contents/tags` 的仓储
会跟着 `/library` 一起写，仍然是一个实体一个文件。

## 8. 配置

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| `CRYSTDO_ADDR` | `127.0.0.1:8787` | 监听地址 |
| `CRYSTDO_LOG_LEVEL` | `info` | slog 级别 |
| `CRYSTDO_DB_DSN` | 必填 | 必须 `parseTime=true&loc=UTC` |
| `CRYSTDO_JWT_SECRET` | 必填 | ≥ 32 字节，启动校验 |
| `CRYSTDO_JWT_SECRET_PREVIOUS` | 空 | 密钥轮换过渡期验旧 token |
| `CRYSTDO_ACCESS_TTL` | `15m` | access token 有效期 |
| `CRYSTDO_REFRESH_TTL` | `720h` | refresh token 有效期 |
| `CRYSTDO_MASTER_KEY` | 空 | 32 字节 base64，加密 API Key；为空时 `/api/v1/llm/*`、`/diagrams/*` 不注册 |
| `CRYSTDO_LLM_TIMEOUT` | `120s` | 调模型接口超时 |

## 9. 可观测性

- JSON 日志（`log/slog`），每条带 `request_id`，响应头回传 `X-Request-Id`
- 登录成功/失败记录 handle、ip、ua；**不记密码和 token**
- `/healthz` 不查库（进程存活），将来 `/readyz` 查数据库
- 慢查询先靠 MySQL 慢日志，不引 APM

## 10. 部署设想

- 本机：`go run` / 编译后的二进制 + Docker 里的 MySQL，只监听 `127.0.0.1`
- 上云：Caddy 反代 + 自动 HTTPS，Go 与 MySQL 都不直接暴露；Caddy 后面要信任 `X-Forwarded-For`，否则 IP 限流失效
- 备份：`mysqldump` 每日一次（数据在 Docker 命名卷里，不在工作区）

## 11. 里程碑

| 阶段 | 内容 | 状态 |
| --- | --- | --- |
| M0-a | 骨架、迁移、登录 | ✅ |
| M0-b | `/library` 快照读写 + 前端接入 | ⬜ |
| M1 | 细粒度节点接口、导入 .md、回收站 | ⬜ |
| M2 | 增量同步、离线队列、冲突合并 | ⬜ |
| M3 | 全文搜索、附件、docx/pdf | ⬜ |

## 12. 已知取舍

1. **单实例假设**：限流计数在内存，多实例要换 Redis。
2. **快照模型会把整棵树传来传去**：几万篇以内没问题，再大就靠懒加载 + 增量。
3. **软删除需要清理任务**：否则废数据一直涨（M2 加定时清理）。
4. **`PUT /library` 是"最后写入者赢"**：真并发编辑会丢改动，靠 409 让用户知情，M2 再细化。

## 监控（2026-12-07）

`/metrics` 暴露三类指标：

| 类型 | 例子 | 用途 |
| --- | --- | --- |
| Counter | `crystdo_http_requests_total{route,method,status}` | QPS、错误率 |
| Histogram | `crystdo_http_request_duration_seconds` | P50/P95/P99 |
| Gauge | `crystdo_db_open_connections`、`in_use`、`wait_count` | 连接池压力 |

- 中间件按 `req.Pattern` 打标签（模板路由，不含 id），避免基数爆炸
- 自己实现文本格式，没引 `client_golang`（`go get` 在本机写 `go.mod` 失败）
- Prometheus + Grafana 在 `CrystDo-server/deploy/monitoring`，`docker compose up -d` 即可，看板已 provision
- LLM / SSE 指标还没埋，下一步再做
