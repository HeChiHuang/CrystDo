# CrystDo-One

整个项目的架构文档。**代码在各自的工程目录里，这里只放"为什么这样做"。**

## 全局架构

```
┌────────────────────────┐        ┌────────────────────────┐
│ CrystDo-frontend-      │        │ CrystDo-frontend-web   │
│ desktop（Electron）    │        │ 网页版（搁置）          │
│ 主线                   │        │ localStorage           │
└───────────┬────────────┘        └───────────┬────────────┘
            │   HTTP + JWT（计划中）           │
            └───────────────┬─────────────────┘
                            ▼
              ┌──────────────────────────┐
              │      CrystDo-server      │
              │  Go 1.27 · REST · 单用户 │
              └────────────┬─────────────┘
                           │ database/sql
                           ▼
              ┌──────────────────────────┐
              │   MySQL 8.0.43 (Docker)  │
              │      127.0.0.1:3307      │
              └──────────────────────────┘
```

数据只有一份，形状是前端定义好的 `AppData`（profile + sections 树 + contents 字典）。
后端的目标就是让它变成两端共享的唯一真相源。

## 文档索引

### 后端

| 文档 | 内容 |
| --- | --- |
| [backend/01-architecture.md](backend/01-architecture.md) | 服务分层、请求链路、同步模型、API 清单、里程碑 |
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
| 桌面端 | ✅ 能启动、能读写本地 `data/library.json`（seed 14 篇） |
| 后端骨架 | ✅ 配置、日志、路由、健康检查、优雅退出 |
| 数据库 | ✅ 7 张表（含 `refresh_tokens`），迁移到 version 2 |
| 登录 | ✅ 8 个接口、限流、刷新旋转、复用检测，单测 11 个通过 |
| `GET/PUT /library` | ⬜ 下一步 |
| 前端接 API | ⬜ 等 `/library` |
| 网页版 | ⏸ 搁置（代码保留） |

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
