# CrystDo

自用的**学习笔记 / 知识库**应用：桌面端写作、网页端阅读，后端提供账号与多端同步。

当前处于 M0 阶段：登录系统已跑通，`/library` 多端同步还在写。

## 目录

| 路径 | 说明 |
| --- | --- |
| [`CrystDo-frontend-desktop/`](CrystDo-frontend-desktop/) | **主线**。Electron 45 桌面客户端，自绘标题栏，数据落在 `data/library.json` |
| [`CrystDo-frontend-web/`](CrystDo-frontend-web/) | 网页版（React + Vite），数据在 localStorage，已搁置 |
| [`CrystDo-server/`](CrystDo-server/) | Go 后端：JWT 登录、refresh 旋转、限流、goose 迁移 |
| [`CrystDo-One/`](CrystDo-One/) | 设计文档：架构、数据库、鉴权，以及两端的实现笔记 |

## 技术栈

- **桌面**：Electron 45 + React 19 + TypeScript + Vite
- **网页**：React + TypeScript + Vite
- **后端**：Go（net/http）＋ MySQL 8.0 ＋ goose 迁移
- **鉴权**：bcrypt 密码、access/refresh 双 token、refresh 旋转与复用检测

## 快速开始

```bash
# 桌面端（主线）
cd CrystDo-frontend-desktop
npm install
npm run dev

# 后端
cd CrystDo-server
# 先按 docs/local-mysql.md 起 MySQL，再设置 CRYSTDO_DB_DSN / CRYSTDO_JWT_SECRET
go build -o bin/crystdo-api.exe ./cmd/api
./bin/crystdo-api.exe serve
```

各子项目的详细说明见各自的 `README.md`。

## 配置

`.env` 只在本机存在，不入库；需要时从 `.env.example` 复制后改掉密码：

```bash
copy .env.example .env
```

## 数据

笔记数据（`data/library.json`）属于个人内容，已在 `.gitignore` 中排除，不会上传。
桌面端写入采用「先写 `.tmp` 再改名」，写到一半崩溃不会损坏数据。
