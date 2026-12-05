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

### M0：快照（当前目标）

```
客户端启动 → GET /library（带 ETag = library_version）
  ├─ 304 → 用本地缓存
  └─ 200 → 覆盖本地
编辑保存 → PUT /library（If-Match: 本地记住的版本）
  ├─ 200 → 更新本地版本
  └─ 409 → 提示"另一端已修改"，由用户选择覆盖或放弃
```

`PUT /library` 必须是**事务内差分**，不能删表重插：

1. 校验 `If-Match` 与 `users.library_version` 一致
2. 快照拍平成 map，与库中现有行比对
3. 新增 → INSERT；变化 → UPDATE；消失 → 置 `deleted_at`
4. 正文按 `body_hash` 判断，变了才更新并 `version + 1`
5. 标签整组替换（数量少，避免逐条 diff）
6. `library_version + 1`，提交，返回新 ETag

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

### 待实现（M0 剩余）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/v1/library` | 整库快照，带 `ETag` |
| PUT | `/api/v1/library` | 整库覆盖，必须带 `If-Match` |

### 后续

M1：`/sections`、`/nodes`（CRUD、move、软删除）、`/docs/{id}/content`、`/import`
M2：`/changes?since=`、`/auth/sessions`（设备列表）
M3：`/search?q=`、附件

## 7. 代码结构

```
CrystDo-server/
  cmd/api/               入口：子命令（serve/createuser/passwd/version）、配置、优雅退出
  internal/config/       env → Config
  internal/auth/         密码、JWT、refresh、限流、登录用例
  internal/httpapi/      router、中间件、handler、错误响应
  internal/store/        MySQL 连接池 + users / refresh_tokens 仓储
  migrations/            goose 迁移（0001 建表、0002 登录）
  docs/local-mysql.md    Docker 起 MySQL 的步骤
```

`internal/store` 目前只实现了登录需要的两张表；`sections/nodes/contents/tags` 的仓储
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
