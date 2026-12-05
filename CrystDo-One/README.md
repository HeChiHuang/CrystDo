# CrystDo-One

整个项目的架构文档。**代码在各自的工程目录里，这里只放"为什么这样做"。**

## 全局架构

```
┌────────────────────────┐        ┌────────────────────────┐
│ CrystDo-frontend-      │        │ CrystDo-frontend-web   │
│ desktop（Electron）    │        │ 网页版（搁置）          │
│ 主线                   │        │ localStorage           │
└───────────┬────────────┘        └───────────┬────────────┘
            │ HTTP + JWT                      │
            └───────────────┬─────────────────┘
                            ▼
              ┌──────────────────────────┐        ┌──────────────────┐
              │      CrystDo-server      │ HTTPS  │ 模型服务          │
              │  Go 1.27 · REST          │───────▶│ DeepSeek / 兼容   │
              └────────────┬─────────────┘        └──────────────────┘
                           │ database/sql
                           ▼
              ┌──────────────────────────┐
              │   MySQL 8.0.43 (Docker)  │
              │      127.0.0.1:3307      │
              └──────────────────────────┘

桌面端本地：data/library.json（文档快照）+ data/diagrams/（archify 渲染出的 HTML）
```

数据只有一份，形状是前端定义好的 `AppData`（profile + sections 树 + contents 字典）。
后端的目标就是让它变成两端共享的唯一真相源。

**API key 永远不落客户端**：用户在桌面端填一次，服务端用 AES-256-GCM 加密存库，
之后所有模型调用都走后端代理；客户端只拿得到 `sk-…cdef` 这种掩码。

## 文档索引

### 后端

| 文档 | 内容 |
| --- | --- |
| [backend/01-architecture.md](backend/01-architecture.md) | 服务分层、请求链路、同步模型、LLM 与架构图生成、API 清单、里程碑 |
| [backend/02-database.md](backend/02-database.md) | 表结构、索引、版本号、软删除、迁移规范 |
| [backend/03-auth.md](backend/03-auth.md) | 登录系统：JWT + refresh token、限流、客户端存储 |

### 前端

| 文档 | 内容 |
| --- | --- |
| [frontend/01-desktop.md](frontend/01-desktop.md) | Electron 桌面端：进程模型、IPC、存储、启动链路、环境坑 |
| [frontend/02-web.md](frontend/02-web.md) | 网页版：现状、与桌面端的差异、复活计划 |

## 当前进度（2026-12-05）

| 部分 | 状态 |
| --- | --- |
| 桌面端 | ✅ 启动、读写本地 `data/library.json`（seed 14 篇）、设置页 |
| 后端骨架 | ✅ 配置、日志、路由、CORS、健康检查、优雅退出 |
| 数据库 | ✅ 8 张表（含 `llm_providers`），迁移到 version 3 |
| 登录 | ✅ 8 个接口、限流、刷新旋转、复用检测，单测 11 个 |
| 模型配置 | ✅ 加密存 key、CRUD、测试、代理对话；单测覆盖加解密/客户端/用例 |
| 架构图 | ✅ 生成 → 校验 → 渲染 → 预览 → 保存，失败带诊断重试 3 次 |
| `GET/PUT /library` | ⬜ 下一步（目前整库同步仍走本地 JSON） |
| 前端接 API | ◐ 模型设置已接；library 还没接 |
| 网页版 | ⏸ 搁置（代码保留） |

## 2026-12-05 更新

一天里把"模型接入 + 架构图生成"整条链路打通了：

1. **模型配置**（`llm_providers` 表 + `/api/v1/llm/*`）
   key 用 AES-256-GCM 加密入库，主密钥在环境变量；接口只回掩码；默认 provider 顺位
2. **桌面端设置页**（`⋯ → 模型设置…`）
   填 base_url / model / key，测试连通，改了 key 不用重贴（留空 = 保持）
3. **架构图生成**（`POST /api/v1/diagrams/generate`）
   后端拼 prompt、模型出 archify JSON、客户端 `validate` + `render`、iframe 预览
4. **看图界面**
   左上角返回、底部 DeepSeek 式输入框（不满意直接说，重生成）、预览态可存可弃

### 架构上的三个变化

| 变化 | 影响 |
| --- | --- |
| 后端第一次"替用户调外部服务" | 多了一层出口鉴权：key 加密、按用户隔离、超时 120s、错误映射 502 |
| 桌面端第一次"跨进程跑第三方 CLI" | 主进程多了 Node 子进程管理；archify 失败要能拿到诊断 |
| 桌面端第一次连后端 | CSP 要放行 `connect-src`；后端要回 PNA 头；token 放 localStorage 并自动刷新 |

### 已知取舍

- 架构图元数据仍存 `data/diagrams/index.json`，等 `diagrams` 表落地后再迁库
- 生成时整篇文档由客户端上传（后端还没有 `/library`）
- 连线不画 label、不加 boundary：这两类最容易触发 archify 的布局校验，
  模型一次排不对；语义放在节点名和 `cards` 里

## 相关目录

| 目录 | 说明 |
| --- | --- |
| `../CrystDo-server` | Go 后端 |
| `../CrystDo-frontend-desktop` | Windows 客户端（Electron + React） |
| `../CrystDo-frontend-web` | 网页版（React + localStorage） |
| `../data` | 桌面端数据目录（`library.json`） |
| `../compose.yaml` | 本机 MySQL（Docker） |

## 一条贯穿全局的约定

**ID 由客户端生成，服务端只当不透明字符串存。**
这样离线也能新建节点，多端合并不会撞号，服务端不需要自增序列。代价是不能靠 ID 排序，
顺序靠 `sort_order` 和 `created_at`。
