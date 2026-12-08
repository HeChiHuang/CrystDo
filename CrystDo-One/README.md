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
| [frontend/03-mobile.md](frontend/03-mobile.md) | 手机端 PWA：为什么不做原生、iOS 坑、数据边界 |
| [frontend/04-resume.md](frontend/04-resume.md) | 简历模块：CanvasEditor 集成、本地存储、一页 PDF |
| [glossary.md](glossary.md) | 术语表：统一用词、命名风格、待确认的词 |

## 当前进度（2026-12-07）

| 部分 | 状态 |
| --- | --- |
| 桌面端 | ✅ 启动、读写本地 `data/library.json`（seed 14 篇）、设置页 |
| 后端骨架 | ✅ 配置、日志、路由、CORS、健康检查、优雅退出 |
| 数据库 | ✅ 含面试/计划/简历表，迁移到 version 9 |
| 登录 | ✅ 8 个接口、限流、刷新旋转、复用检测，单测 11 个 |
| 模型配置 | ✅ 加密存 key、CRUD、测试、代理对话；单测覆盖加解密/客户端/用例 |
| 架构图 | ✅ 生成 → 校验 → 渲染 → 预览 → 保存，失败带诊断重试 3 次 |
| 工作台 / 学习计划 | ✅ 首页概览、欢迎弹窗、按日期安排计划；该补一键进计划 |
| 模拟面试 | ✅ 逐题追问、SSE 流式、风格、复盘报告；求解答、面试记录 |
| `GET/PUT /library` | ✅ 后端 + 桌面端接入（本地优先、防抖同步、冲突提示） |
| 前端接 API | ✅ 模型设置 + 整库同步 |
| 品牌 / 图标 | ✅ 三端窗口图标、favicon、PWA 图标；桌面标题栏与手机抽屉接入 |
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

## 2026-12-06 更新

把「后端是唯一真相源」这一步接上了：

1. **`GET/PUT /api/v1/library`**：嵌套树 + `base_version` 乐观锁 + 事务差分 + 软删除
2. **桌面端同步**：启动先读本地、再拉服务端；首次连接自动把本地 14 篇上传；保存防抖 2 秒
3. **冲突处理**：版本对不上显示黄条，二选一「拉取服务端 / 用本地覆盖」，不静默覆盖
4. **命名规范**：`AGENTS.md` 约定「要商量 / 不商量」的边界，`glossary.md` 记已定的词

### 同步的形状

```
桌面端 data/library.json  ──GET/PUT──▶  Go  ──▶  MySQL（sections/nodes/doc_contents/tags）
        ↑ 本地优先，永远先写成功
```

- 服务端是唯一真相源，本地文件降级为缓存 + 离线草稿
- 整库 29KB，一次传完；不做增量、不做 WebSocket

## 2026-12-07 更新

品牌落地：一套图标交出去，三个端把占位标全部换掉。

1. **标记分两层**
   App 图标（窗口 / 任务栏 / PWA 主屏）用完整插画：烧瓶 + 瓶底一颗晶体 + 七彩液面；
   界面内（桌面标题栏、手机抽屉）用简化标 `crystdo-mark-small.svg`——同一颗晶体。
   原因很实在：插画缩到 18px 会糊成一块彩色方点，晶体在 16px 仍认得出。

2. **不把图标矢量化**
   试过用 VTracer 把参考图描成 SVG（3781 条路径、1.1 MB），128px 以下光晕被切成色带、
   还带白噪点。结论：图标主体用位图，矢量只保留一份大图备份。

3. **母版只有一个位置**
   `brand/` 放母版（1024 图标、`.ico`、两张封面、尺寸检查表），三个端只取用，不各存一份。

4. **主题色跟着图标底色走**
   `#070d20`，写进 `manifest.webmanifest` 的 `background_color` / `theme_color`，以及两端 `theme-color`。

### 两套标的边界

| 场景 | 用什么 | 从多大开始可靠 |
| --- | --- | --- |
| 窗口、任务栏、PWA 主屏 | 完整插画（`crystdo-1024.png` / `crystdo.ico`） | 48px |
| 界面内标识 | 晶体（`crystdo-mark-small.svg`） | 16px |
| 网页大图、印刷 | `crystdo-mark.svg`（1.1 MB 矢量） | 400px |

### 怎么做的

原图是 AI 生成的插画（不是矢量），图标的做法是**位图主体 + 圆角底板**：

1. 裁掉右下角水印（裁切框 `(0,0)-(1400,1400)`，只切到一点外发光）
2. 主体缩到 90%，按实测中心摆正，四边 smoothstep 渐隐到同色暗底
3. 圆角底板半径 226‰，内缘一道极淡的亮线

生成脚本暂存在 `.tmp/logo-work/`（临时目录），要长期复现再搬进 `brand/tools/`。

### 已知取舍

- 图标是位图：16 / 24px 下细节会糊，这是插画图标的固有代价，不是参数没调好
- 桌面端标题栏只放 20px 的晶体标，不放完整插画（放了就是一团色块）
- 手机端表头的标只在「一个分区都没有」时出现——首页会自动跳到第一个分区，
  日常能看到的品牌位是抽屉顶部
- 本机上桌面端、网页版两个目录带低级完整性写入限制，沙箱里的进程写不进去（构建要提权）；
  本地正常开发不受影响

## 2026-12-07 晚间更新

### 模拟面试

- **不会，求解答**：`interview_messages.kind = help`，讲解按「答案 / 要点 / 来源 / 追问」输出，然后追问一次；`score = NULL`，不计入平均分
- **面试记录**：入口改成两个 tab（开始面试 / 面试记录），列表按时间倒序，点进去看完整对话与报告
- **来源落库**：建会话时选的 `doc_ids` / `resume_note_ids` 现在会存下来，详情页显示来源文档

### 复盘结晶 v1

- 报告拆字段存 `report_data`：总分、四维（基础/深度/表达/取舍）、该补、做得好、复习点、成熟度
- 报告可编辑：`PUT /api/v1/interview/sessions/{id}/report`，改一个字能存
- 「该补」每条可以一键写进 `plan_items`，计划项带 `doc_id` 指回原文
- 成熟度自动推断：改过 → 半成品；被计划引用 → 晶体；也能手动覆盖
- 新建面试可以勾选上次的「该补」，作为这次面试的 `focus`

### 监控

- 后端新增 `/metrics`：HTTP 请求数/耗时直方图、数据库连接池
- `CrystDo-server/deploy/monitoring` 里有 Prometheus + Grafana，看板已 provision
- LLM 与 SSE 的首字节/流时长还没埋点

### 一键启动

- `scripts/quickstart.ps1` / `.sh`：检查环境、生成 `.env`、起 MySQL、迁移、建号、起后端、起桌面端
- 根 README 增加 Quick Start 和常见问题
- 已有数据库时拒绝重新生成密钥（主密钥变了会让已存 API Key 解不开）

### 简历模块

- CanvasEditor 作为 git submodule 接入，Vite alias 指向源码
- 已做：选中、属性面板（字体/字号/颜色/粗细）、双击改字、图层/复制/删除、100% 视图与滚轮边界
- 未做：本地文件存储、导出 PDF

### 这条线定下来的事

| 决定 | 原因 |
| --- | --- |
| 求解答记「求助」，不计分 | 计满分会让面试报告失去参考价值 |
| 复盘结晶挂在面试会话下 | v1 先不单独建晶体库，等内容多了再说 |
| 报告保留全文 + `report_data` | 全文兜底，结构化字段给编辑器和后续统计用 |
## 2026-12-08 复习模块（教学式面试）

把 interview-recall skill 的完整流程搬进 CrystDo，入口在侧栏「复习」。

### 题库

- 解析 skill 的 `syllabus.md` → 153 道题、20 个模块（120 道核心题）
- 启动时若表为空自动 seed，全局共享；个人追加的题走 `user_id`
- 每题带题号、模块、考察点、默认级别（P1 高频 / P2 低频）、JavaGuide 路径

### 数据

| 表 | 用途 |
| --- | --- |
| `recall_questions` | 题库（`user_id IS NULL` 为内置） |
| `recall_config` | 追问深度、题库范围 |
| `recall_notes` | 单题笔记：原话、纠错 JSON、口述版、追问、掌握度 |
| `recall_sessions` | 练习会话（teach / review） |
| `recall_messages` | 会话消息（question / original / correction） |
| `recall_reviews` | 间隔复习（due_at、stage） |

### 流程

```
建会话（自动选题 / 指定题目）
  → ask（SSE）出题，拆 2~4 个小问，末尾给「去哪查」
  → 用户口述，原话先落库（模型只读）
  → answer（SSE）返回 JSON：纠错表 / 漏点 / 30 秒版 / 展开版 / 追问
  → 服务端解析 JSON 写回 recall_notes
  → 定档（0-3），写掌握度并排复习：1/3/7 天，失败降到 1 天
  → 自动选下一题
```

### 接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/v1/recall/questions` | 题库列表（带掌握度） |
| GET/PUT | `/api/v1/recall/config` | 追问深度、范围 |
| GET/PUT | `/api/v1/recall/notes/{id}` | 单题笔记 |
| POST | `/api/v1/recall/sessions` | 建会话，可传 `question_id` 指定题目 |
| GET | `/api/v1/recall/sessions/{id}` | 会话 + 消息 + 当前题 |
| POST | `/api/v1/recall/sessions/{id}/ask` | SSE 出题 |
| POST | `/api/v1/recall/sessions/{id}/answer` | SSE 纠错 + 口述版 + 追问 |
| POST | `/api/v1/recall/sessions/{id}/mastery` | 定档、排复习、下一题 |

### 首次启动引导（2026-12-08 晚）

- 空库第一次进工作台，弹一次选择：**导入 CrystDo 文档**（产品/技术，18 篇）或**从空白开始**
- 文档通过 `go:embed` 打包进后端（`internal/library/bootstrap_docs.json`）
- 接口 `POST /api/v1/library/bootstrap`：只在库为空时执行，重复调用 409；文档 id 按用户加前缀，避免撞主键
- 没配模型时，工作台顶部常驻提示，点「去配置」直接打开设置

### 还没做

- 复习模式（`mode=review`）只做了选题优先，缺少「今日到期」入口
- 大纲页（P0/P1 覆盖、掌握度分布）
- 笔记导出 Markdown
- 面试「该补」生成补漏题
## 相关目录

| 目录 | 说明 |
| --- | --- |
| `../CrystDo-server` | Go 后端 |
| `../CrystDo-frontend-desktop` | Windows 客户端（Electron + React） |
| `../CrystDo-frontend-web` | 网页版（React + localStorage） |
| `../brand` | 图标母版、`.ico`、封面、尺寸检查表 |
| `../data` | 桌面端数据目录（`library.json`） |
| `../compose.yaml` | 本机 MySQL（Docker） |

## 一条贯穿全局的约定

**ID 由客户端生成，服务端只当不透明字符串存。**
这样离线也能新建节点，多端合并不会撞号，服务端不需要自增序列。代价是不能靠 ID 排序，
顺序靠 `sort_order` 和 `created_at`。
