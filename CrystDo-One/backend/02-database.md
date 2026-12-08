# 数据库设计

> 迁移文件：[`CrystDo-server/migrations/`](../../CrystDo-server/migrations/)（`0001_init.sql`、`0002_auth.sql`）
> 本机实例：Docker `mysql:8.0.43`，`127.0.0.1:3307`，库名 `crystdo`，已迁移到 version 2

## 1. 设计原则

1. 元数据和正文分开：树查询不读大文本。
2. 树用单表 + `parent_id`，不建闭包表、不存物化路径。
3. ID 由客户端生成，服务端只当不透明字符串。
4. 软删除 + 版本号：多端同步需要墓碑，冲突检测需要版本。
5. 时间统一 UTC（`DATETIME(3)`），展示时由前端转本地。

## 2. 实体关系

```
users 1 ─── n sections 1 ─── n nodes ──┬── 1 doc_contents   (仅 type='doc')
                                       └── n node_tags ── n tags
                     nodes.parent_id ──┐
                     （自引用，构成树） └──▶ nodes.id

users 1 ─── n refresh_tokens            （登录会话，0002）
```

## 3. 表结构

### 3.1 `users`

| 列 | 类型 | 说明 |
| --- | --- | --- |
| `id` | `VARCHAR(64)` PK | 客户端/服务端生成的用户 ID |
| `handle` | `VARCHAR(64)` UNIQUE | 登录名，也是前端 `profile.handle` |
| `display_name` | `VARCHAR(64)` | 昵称 |
| `bio` | `VARCHAR(255)` | 签名 |
| `avatar_url` | `VARCHAR(512)` | 头像，空串表示用首字母渐变 |
| `password_hash` | `VARCHAR(255)` | bcrypt，60 字符 |
| `password_updated_at` | `DATETIME(3) NULL` | 上次改密时间（0002） |
| `disabled_at` | `DATETIME(3) NULL` | 停用账号（0002） |
| `library_version` | `BIGINT` | 整库快照的乐观锁版本，`ETag` 来源 |
| `created_at` / `updated_at` | `DATETIME(3)` | 自动维护 |

### 3.2 `sections`（左侧分区）

| 列 | 类型 | 说明 |
| --- | --- | --- |
| `id` | `VARCHAR(64)` PK | |
| `user_id` | `VARCHAR(64)` FK → `users.id` | |
| `title` | `VARCHAR(128)` | |
| `icon` | `VARCHAR(16)` | emoji，utf8mb4 才能存 |
| `sort_order` | `INT` | 分区顺序，连续整数 |
| `created_at` / `updated_at` | `DATETIME(3)` | |
| `deleted_at` | `DATETIME(3) NULL` | 非空 = 已删除 |

索引 `idx_sections_user (user_id, deleted_at, sort_order)`：按用户取分区并按序返回。

### 3.3 `nodes`（目录 / 文档，核心表）

| 列 | 类型 | 说明 |
| --- | --- | --- |
| `id` | `VARCHAR(64)` PK | 客户端生成，`f_` / `d_` 前缀 |
| `user_id` | `VARCHAR(64)` | 冗余一份，省 JOIN |
| `section_id` | `VARCHAR(64)` FK → `sections.id` | |
| `parent_id` | `VARCHAR(64) NULL` | 父节点；`NULL` = 分区直接子级 |
| `type` | `ENUM('folder','doc')` | |
| `title` | `VARCHAR(255)` | |
| `sort_order` | `INT` | 同一父节点下的顺序 |
| `progress` | `ENUM('unread','reading','mastered') NULL` | 仅 doc |
| `version` | `BIGINT` | 单节点乐观锁（M1 用） |
| `created_at` / `updated_at` | `DATETIME(3)` | |
| `deleted_at` | `DATETIME(3) NULL` | |

索引：

- `idx_nodes_section (user_id, section_id, deleted_at)` — 读某个分区的整棵树
- `idx_nodes_parent (parent_id, deleted_at, sort_order)` — 读直接子级、移动后重排

**`parent_id` 故意不加外键**：移动会频繁改这列，有外键时并发移动容易死锁；
父子关系由 service 校验（移动前检查目标不是自己的后代）。

### 3.4 `doc_contents`（正文）

| 列 | 类型 | 说明 |
| --- | --- | --- |
| `doc_id` | `VARCHAR(64)` PK, FK → `nodes.id` | 一篇一行 |
| `body` | `MEDIUMTEXT` | Markdown 原文，上限 16 MB；应用层限 4 MB |
| `body_hash` | `BINARY(32)` | `SHA-256(body)`，未变就跳过 UPDATE |
| `version` | `BIGINT` | 正文自己的版本（M1 的 `If-Match`） |
| `updated_at` | `DATETIME(3)` | |

大字段会落到 InnoDB 溢出页，不影响 `nodes` 的列表查询。

### 3.5 `tags` / `node_tags`

```sql
tags(id, user_id, name)        UNIQUE(user_id, name)
node_tags(node_id, tag_id)     PRIMARY KEY(node_id, tag_id)
```

- 标签按用户去重，改名只改 `tags.name` 一处
- `node_tags` 对 `nodes` / `tags` 都有 `ON DELETE CASCADE`
- 单篇标签更新时整组替换（`DELETE` + 批量 `INSERT`），比逐条 diff 简单且不易错

### 3.6 `refresh_tokens`（登录会话，0002）

| 列 | 类型 | 说明 |
| --- | --- | --- |
| `id` | `VARCHAR(64)` PK | 会话 ID，设备管理时给人看 |
| `user_id` | `VARCHAR(64)` FK → `users.id` | |
| `family_id` | `VARCHAR(64)` | 一条登录链，旋转时沿用 |
| `token_hash` | `BINARY(32)` UNIQUE | 明文 token 的 SHA-256 |
| `issued_at` / `expires_at` | `DATETIME(3)` | 30 天滑动 |
| `used_at` | `DATETIME(3) NULL` | 非空再被使用 = 复用，撤销整条 family |
| `revoked_at` | `DATETIME(3) NULL` | 非空 = 已撤销 |
| `replaced_by` | `VARCHAR(64)` NULL | 旋转后的新会话 ID |
| `user_agent` / `ip` | `VARCHAR` | 设备列表的数据来源 |

索引：`uk_refresh_token(token_hash)`、`idx_refresh_family(family_id)`、
`idx_refresh_user(user_id, revoked_at, expires_at)`。

完整 DDL 见迁移文件；这里只解释设计意图。

### 3.7 `llm_providers`（模型配置，0003）

用户自己填的模型服务（DeepSeek / OpenAI 兼容 / 本地 Ollama）。

| 列 | 类型 | 说明 |
| --- | --- | --- |
| `id` | `VARCHAR(64)` PK | |
| `user_id` | `VARCHAR(64)` FK → `users.id` | 每个用户一份配置 |
| `name` | `VARCHAR(64)` | 显示名，例如 "DeepSeek 官方" |
| `base_url` | `VARCHAR(255)` | OpenAI 兼容地址，例如 `https://api.deepseek.com/v1` |
| `model` | `VARCHAR(128)` | 模型名 |
| `api_key_enc` | `BLOB` | **AES-256-GCM 密文**（nonce ‖ ciphertext）；明文永不落库 |
| `key_hint` | `VARCHAR(16)` | 掩码，例如 `sk-…cdef`，列表直接读 |
| `is_default` | `TINYINT(1)` | 默认 provider；每个用户最多一个 |
| `created_at` / `updated_at` | `DATETIME(3)` | |

两条约束：

- 主密钥 `CRYSTDO_MASTER_KEY` 放在**环境变量**里，不进库；没有它，库被拖走也解不开
- 接口只写不读：`GET` 只返回 `key_hint`，明文只在服务端解密后用于调模型

## 4. 关键设计决策

### 4.1 为什么树用单表 + `parent_id`

| 方案 | 查子树 | 写入 | 复杂度 |
| --- | --- | --- | --- |
| **单表 + `parent_id`（选它）** | 递归 CTE | 改一行 | 最低 |
| 闭包表 | 一条 SQL | 移动时重写多行 | 中 |
| 物化路径 | `LIKE 'a/b%'` | 移动时批量改后代 | 中 |

千级节点下递归 CTE 完全够用；少一个必须同步维护的结构，就少一类 bug。

### 4.2 为什么正文单独一张表

`nodes` 会被频繁扫描（拼树、移动、排序）。正文留在同表会让每行可能带 1 MB 文本，
放大列表查询的 IO。拆开后 `nodes` 平均行宽不到 300 字节。

### 4.3 为什么 ID 不是自增

- 客户端离线也能定 ID，不用先向服务端要号
- 多端合并不撞号
- 代价：不能按 ID 排序（用 `sort_order` / `created_at`），B+ 树插入随机（自用规模无感）

建议 ULID（可按时间排），但数据库不强制，只要求客户端保证唯一。

### 4.4 三个版本号各管什么

| 版本 | 位置 | 粒度 | 用途 |
| --- | --- | --- | --- |
| `users.library_version` | 用户 | 整库快照 | `GET/PUT /library` 的 ETag |
| `nodes.version` | 节点 | 标题/位置/标签 | M1 细粒度接口的 `If-Match` |
| `doc_contents.version` | 正文 | 正文 | 正文单独 `PUT` 时的冲突检测 |

### 4.5 软删除与回收站

- 删除 = `UPDATE ... SET deleted_at = UTC_TIMESTAMP(3)`，递归标记子级
- 所有读查询带 `deleted_at IS NULL`
- 物理清理交给 M2 的定时任务：删掉 `deleted_at` 超过 30 天的行
- 好处：其他端拉增量时能收到"这条被删了"，而不是"突然消失"

## 5. 类型约定

| 场景 | 选择 | 原因 |
| --- | --- | --- |
| 时间 | `DATETIME(3)` UTC | 毫秒精度；不用 `TIMESTAMP`（2038、隐式时区） |
| 主键 | `VARCHAR(64)` | 客户端生成的字符串 ID |
| 大文本 | `MEDIUMTEXT` | 16 MB 上限，远超单篇文档 |
| 哈希 | `BINARY(32)` | SHA-256 定长，比十六进制省一半 |
| 枚举 | `ENUM` | 值域稳定，省空间且自带校验 |
| 布尔 | 不用 | 用 `deleted_at IS NULL` / `disabled_at IS NULL` 表达 |

**时间转换**：前端 `createdAt/updatedAt` 是 JS 毫秒时间戳，落库 `time.UnixMilli(x).UTC()`，
读出 `.UnixMilli()`。转换只发生在 service 层，store 只认 `time.Time`。

## 6. 迁移规范

- 工具：**goose**，`-- +goose Up` / `-- +goose Down`
- 命名：`0003_add_changes_table.sql`；**已执行的迁移文件永远不要再编辑**
- **不要随便用 `StatementBegin/StatementEnd`**：它要求连接开 `multiStatements=true`，
  否则报 1064（已经踩过一次）
- 每个迁移先在空库上从 0 跑一遍
- `goose_db_version` 不要手改

```powershell
$dsn = 'crystdo:密码@tcp(127.0.0.1:3307)/crystdo?parseTime=true&charset=utf8mb4'
C:\CrystDo\.tools\gopath\bin\goose.exe -dir C:\CrystDo\CrystDo-server\migrations mysql $dsn up
```

## 7. 当前实例

| 项 | 值 |
| --- | --- |
| 运行方式 | Docker Compose（[compose.yaml](../../compose.yaml)） |
| 容器 | `crystdo-mysql` / `mysql:8.0.43` |
| 连接 | `127.0.0.1:3307` → 容器 3306 |
| 库 | `crystdo`，`utf8mb4_0900_ai_ci`，时区 `+00:00` |
| 应用账号 | `crystdo`，仅 `crystdo` 库权限 |
| 数据卷 | `crystdo_crystdo-mysql-data`（在 Docker 里，不在工作区） |
| 迁移 | `0001_init.sql`、`0002_auth.sql`、`0003_llm_providers.sql`（version 3） |
| 现有数据 | `users` 1 行（`huangfu`）；`llm_providers` 1 行（DeepSeek，`api_key_enc` 为 63 字节密文） |

启动、备份、排错步骤见 [`CrystDo-server/docs/local-mysql.md`](../../CrystDo-server/docs/local-mysql.md)。

## 8. 数据量预估

| 规模 | `nodes` 行数 | 树查询 | 全量快照 JSON | 结论 |
| --- | --- | --- | --- | --- |
| 1 千篇 | 1k | 毫秒级 | ~1 MB | 随便玩 |
| 1 万篇 | 10k | 毫秒级 | ~5 MB | 需要 gzip + ETag |
| 10 万篇 | 100k | 十毫秒级 | ~40 MB | 必须懒加载 + 增量 |

正文平均 10～30 KB，1 万篇约 200 MB，MySQL 毫无压力。

## 9. 未来演进

| 需求 | 改动 | 触发条件 |
| --- | --- | --- |
| 增量同步 | 加 `changes(seq, ...)` | M2 |
| 全文搜索 | `FULLTEXT(body) WITH PARSER ngram` | M3（正文留在 MySQL 才能用） |
| 多用户 | 表里已有 `user_id`，加注册/权限即可 | 要分享时 |
| 附件 | `attachments(doc_id, storage_key, ...)` + OSS | 要传图片/docx 时 |
| 历史版本 | `doc_revisions(doc_id, version, body)` | 想回溯编辑时 |

## 7. 迁移清单（截至 2026-12-07）

| 版本 | 文件 | 内容 |
| --- | --- | --- |
| 0004 | `0004_interview.sql` | `interview_styles`、`resume_notes`、`interview_sessions`、`interview_messages` |
| 0005 | `0005_plan.sql` | `plan_items`（日期、标题、可选文档、时长、完成态） |
| 0006 | `0006_resume.sql` | `resumes`（CanvasEditor 的 `deltaSetLike` JSON，当前保留未接） |
| 0007 | `0007_interview_help.sql` | `interview_messages.kind` 增加 `help` |
| 0008 | `0008_interview_sources.sql` | 会话记录 `doc_ids` / `resume_note_ids`（来源落库） |
| 0009 | `0009_report_data.sql` | 会话记录 `report_data`（总分、四维、该补、成熟度） |
| 0010 | `0010_question_mastery.sql` | CodeTop 题目掌握度表 |
| 0011 | `0011_recall.sql` | 复习模块：题库、配置、笔记、会话、消息、间隔复习 |

### 复盘结晶相关的三列

| 列 | 类型 | 说明 |
| --- | --- | --- |
| `doc_ids` | JSON | 建会话时选的文档，报告里显示来源 |
| `resume_note_ids` | JSON | 建会话时选的简历笔记 |
| `report_data` | JSON | `{ total_score, scores, did_well, to_fix, review_points, body, stage }` |

`report` 仍保留全文，作为兜底与兼容；`report_data` 是可直接编辑的结构化视图。
