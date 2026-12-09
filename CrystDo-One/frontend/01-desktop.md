# 桌面端架构（Electron）

> 目录：`CrystDo-frontend-desktop/`　状态：可运行（本地 JSON），等后端 `/library`

## 1. 技术栈

| 层 | 选择 | 版本 |
| --- | --- | --- |
| 壳 | Electron（官方包，手动放 `vendor/electron`） | **44.7.0** |
| 渲染 | React + TypeScript | 19.3 / TS 7 |
| 构建 | Vite | 8.4 |
| 路由 | react-router-dom（HashRouter） | 7.18 |
| 样式 | Tailwind CSS v4 | 4.3 |
| Markdown | react-markdown + remark-gfm + rehype-slug + github-slugger | 10.x |

没有 UI 组件库：按钮、弹窗、下拉都在 `src/components/ui.tsx` 里手写。

## 2. 进程模型

```
┌───────────────────────────────────────────────┐
│ 主进程 electron/main.js                        │
│  · 创建窗口（无边框、自绘标题栏）               │
│  · 读写 data/library.json（原子写）            │
│  · 窗口控制、打开外部链接、打开数据目录         │
│  · 跑 archify 子进程（validate + render）      │
│  · 维护 data/diagrams/（index.json + HTML）    │
└───────────────┬───────────────────────────────┘
                │ IPC（白名单，13 个通道）
┌───────────────▼───────────────────────────────┐
│ preload electron/preload.js                    │
│  · contextBridge.exposeInMainWorld('hl', {...})│
│  · 页面拿不到 fs / child_process               │
└───────────────┬───────────────────────────────┘
                │ window.hl
┌───────────────▼───────────────────────────────┐
│ 渲染进程 React SPA                             │
│  App → Sidebar / BrowsePage / DocPage …        │
│  StoreContext（所有增删改）→ storage.ts        │
│  api/client.ts（fetch 后端，Bearer + 自动刷新）│
└───────────────────────────────────────────────┘
```

安全设置：`contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`、
`frame: false`（自绘标题栏）、`show: true`（不依赖 `ready-to-show`，加载失败也能看见报错页）。

渲染进程的 CSP 在 `index.html` 里，`connect-src` 放行了 `127.0.0.1:* / localhost:* / https:`；
不放行的话 `fetch` 会被 CSP 直接拒绝（表现为 `Failed to fetch`，后端日志里什么都看不到）。

## 3. IPC 白名单

| 通道 | 方向 | 作用 |
| --- | --- | --- |
| `data:load` | invoke | 读 `library.json`，不存在返回 null |
| `data:save` | invoke | 原子写（先 `.tmp` 再 rename），限制 64 MB |
| `data:path` | invoke | 返回数据目录，界面上"打开数据目录"用 |
| `win:minimize` / `win:close` | send | 窗口控制 |
| `win:toggle-maximize` | send | 最大化/还原 |
| `win:is-maximized` | invoke | 初始状态 |
| `win:maximized` | on | 主进程推送最大化状态变化 |
| `app:open-external` | send | 只放行 http/https |
| `app:open-data-dir` | invoke | 资源管理器打开数据目录 |
| `diagram:list` | invoke | 某篇文档的架构图列表（只返回已保存的） |
| `diagram:render` | invoke | candidate JSON → archify 渲染 → 写文件 + 登记（`saved: false`） |
| `diagram:save` | invoke | 预览转正 |
| `diagram:discard` | invoke | 放弃预览：删文件 + 删索引 |

`src/global.d.ts` 里声明了 `HlBridge`，渲染层直接 `window.hl?.loadData()`；
浏览器里打开时 `window.hl` 是 undefined，`storage.ts` 自动退回 localStorage。

## 4. 数据层

```ts
AppData = {
  version: 1,
  profile: { name, handle, bio, avatar },
  sections: [{ id, title, icon, children: TreeNode[] }],
  contents: { [docId]: "markdown 正文" }
}
```

- **树和正文分开**：改正文不重写树，树结构小、渲染快
- `StoreContext` 持有整份 `AppData`，所有增删改都在这里，改完 `saveData`
- `storage.ts` 是唯一 I/O 出口：`loadData` / `saveData` / `saveDataSync` / `normalize`
- `normalize` 对外部 JSON 做宽容校验（缺字段补默认、类型不对丢弃），导入坏文件不会炸页面
- `src/seed/` 是 14 篇真实 Markdown，首次启动（没有 `library.json`）时落盘

开发时的数据位置：`C:\CrystDo\data\library.json`（项目旁边，可备份、可进 git）；
打包后：`%APPDATA%\crystdo-desktop\data\library.json`。窗口大小记在同目录的 `window.json`。

## 5. 构建与启动链路

```
npm run build   → tsc -b（类型检查） + vite build → dist/
npm run start   → scripts/start.mjs → launch.mjs → Electron 加载 dist/index.html
npm run dev     → scripts/dev.mjs  → Vite(127.0.0.1:5173) + Electron 加载 dev URL
npm run doctor  → 环境自检（Node、electron.exe、能否启动、data 可写、dist 是否存在）
```

`launch.mjs` 负责三件事：

1. **找 electron.exe**：优先 `vendor/electron/electron.exe`，其次 `node_modules/electron`
2. **探测沙箱**：先试 `--version`，失败就自动加 `--no-sandbox`
3. **两段式重试**：仍然秒退就再加 `--disable-gpu --disable-crash-reporter`

`VITE_DEV_SERVER_URL` 有值就是 dev 模式（HMR），否则加载本地 `dist/index.html`。

## 6. 环境坑（都是实测踩出来的）

| 坑 | 现象 | 处理 |
| --- | --- | --- |
| Chromium 沙箱起不来 | 不关沙箱必崩 `0x80000003` | 启动器自动加 `--no-sandbox` |
| **45.6.0 完全不可用** | 一启动 `0xC0000005`，换任何 flag 都崩 | 锁死 **44.7.0** |
| profile 不能放 `%APPDATA%` | 44.7.0 用默认 profile 也 `0xC0000005` | 固定 `--user-data-dir=<项目>/.electron-profile` |
| `ELECTRON_RUN_AS_NODE=1` 全局存在 | `electron.exe --version` 打印 Node 版本，`require('electron')` 拿不到 API | 启动脚本 spawn 前删掉该变量；**不要绕过脚本直接 `electron .`** |
| `localhost` 解析到 `::1` | 窗口报"拒绝连接" | Vite 和 Electron URL 都钉死 `127.0.0.1` |
| CSP 拦内联脚本 | 控制台报 `Executing inline script violates ...` | 主题脚本抽成 `public/theme-boot.js` |
| 工程目录被标了低完整性 | 沙箱内进程写不进去：建目录被拒、`tsc` 写 `tsbuildinfo` 报 `Access is denied`、`Copy-Item` 报「访问被拒绝」。同一个进程写 `brand/` 和移动端 `public/` 却正常，`icacls` 里能看到 `Low Mandatory Level` | 在 `CrystDo-frontend-desktop` / `CrystDo-frontend-web` 里构建、拷资源时临时提权一次；用户本地（非沙箱）开发不受影响。根治要改这两个目录的 Windows 文件权限 |

## 7. 性能约定（改之前先看原因）

| 位置 | 做法 | 原因 |
| --- | --- | --- |
| `MarkdownView.tsx` | `lazy()` 包 `MarkdownBody` | react-markdown 165 KB，首页用不到 |
| `App.tsx` | 路由级 `lazy()` 加载 `DocPage` | 同上 |
| `BrowsePage.preloadDocPage` | 鼠标移到行上就 `import()` | 点进去时 chunk 已就绪 |
| `DocPage` | `key={doc.id}` | 换文档靠 remount 重置状态 |
| `SearchDialog` | `useDeferredValue(query)` | 按键先上屏，过滤让路 |
| `BrowsePage` | `collectTags` / `flattenDocs` 用 `useMemo` | 要遍历整棵树 |
| `.hl-row` | `content-visibility: auto` | 屏外行不渲染，行高固定不抖 |

构建产物：`index 340 KB (gzip 115)` / `DocPage 9.4 KB` / `MarkdownBody 165 KB`。
拆分前是单包 511 KB，把 MarkdownBody 改回静态 import 会立刻涨回去。

## 8. 目录

```
electron/       main.js（窗口/数据/IPC）、preload.js（白名单桥）
scripts/        launch.mjs（找 electron + 沙箱探测）、dev.mjs、start.mjs、doctor.mjs
src/
  App.tsx       路由骨架
  components/   TitleBar Sidebar BrowsePage DocPage SearchDialog ui …
  store/        StoreContext（增删改）、storage.ts（I/O）
  seed/         14 篇 Markdown
  lib/          md.ts（slug）、tree.ts、theme.ts …
  assets/       brand-mark.png（标题栏里的晶体标）
public/         theme-boot.js
build/          icon.ico（窗口 / 任务栏图标）
vendor/electron 官方 Electron（gitignore）
```

## 9. 现状与下一步

**已完成**：本地读写、导入 .md、搜索、标签筛选、大纲、编辑预览、主题、窗口记忆。

**下一步（M0 收尾，接后端）**：

1. `storage.ts` 加 `VITE_API_BASE` 开关：有值走 API，没值继续走本地文件
2. 登录页：`POST /auth/login`，access 放内存、refresh 存磁盘
3. 启动时 `GET /library`（带 ETag）→ 覆盖本地缓存；保存时 `PUT /library`（`If-Match`）
4. 409 冲突：提示"另一端已修改"，让用户选择覆盖或拉取
5. 请求封装：401 + `token_expired` 自动刷新一次并重放（single-flight）

之后才是界面功能（拖拽导入、回收站、docx/pdf）。

## 10. 与后端的契约

| 前端字段 | 后端 |
| --- | --- |
| `profile.*` | `users` |
| `sections[]` | `sections` |
| 树节点 | `nodes`（`parent_id` 还原层级） |
| `contents[docId]` | `doc_contents.body` |
| `doc.tags` | `tags` + `node_tags` |

快照的 JSON 形状与 `AppData` **完全一致**，所以接后端时组件层不需要改。

## 11. 架构图生成链路

文档页的「架构图」按钮 → `DiagramPanel`，分两种状态：

| 状态 | 行为 |
| --- | --- |
| 已有图 | 直接显示 `crystdo-diagram://diagram/<file>` 的 iframe 查看 |
| 没有图 | 显示「生成架构图」；生成后进入**预览**，满意再保存 |

看图界面是全屏 iframe，三块悬浮控件：

- **左上角**圆形返回按钮（Esc 同效），不占布局
- **右上角**：预览态显示「预览中 · 未保存 / 在浏览器打开 / 放弃 / 保存」
- **底部**像 DeepSeek 的输入框：多行自动长高、Enter 重新生成、Shift+Enter 换行、可「收起」成一个小胶囊

注意：这些悬浮控件是盖在 archify 页面上的，所以右上角那组刻意放在 `top-16`，
避开 archify 自己的标题和「导出」按钮。

生成一次的数据流：

```
渲染进程                    主进程                 后端                archify
   │  POST /diagrams/generate │                      │                    │
   │ ─────────────────────────────────────────────▶ │ 模型出 JSON        │
   │ ◀────────────────── candidate spec ─────────── │                    │
   │  sanitizeCandidate()     │                      │                    │
   │  diagram:render ───────▶ │ 写 candidate.json    │                    │
   │                          │ validate + render ──▶│                    │
   │ ◀──────── { file } ───── │ 写 HTML + index.json │                    │
   │  iframe 预览             │                      │                    │
```

三条设计约束，都是实测踩出来的：

1. **prompt 在后端**（`internal/llm/generate.go`），改措辞不用发客户端
2. **渲染不用 `archify finalize`**：它会拉 Chrome 做视觉检查，从 Electron 子进程调用时
   CDP 会超时；改成 `validate`（拿诊断）+ `render`（出 HTML）
3. **渲染前清洗**（`src/lib/candidate.ts`）：钳制 `col`、丢弃非法组件/悬空连线、
   去掉 boundary 和连线 label——这些都会触发 archify 的布局校验

校验失败时 `DiagramPanel` 会自动带诊断重试，最多 3 次。

IPC 新增：

| 通道 | 作用 |
| --- | --- |
| `diagram:render` | candidate JSON → archify 渲染 → 写文件并登记（`saved: false`） |
| `diagram:save` | 预览转正 |
| `diagram:discard` | 放弃预览，删文件 + 删索引 |

渲染依赖本机的 archify CLI，默认找 `~/.dsh/profiles/desktop/.../archify.mjs`，
可用 `CRYSTDO_ARCHIFY_CLI` 指定；没有系统 `node` 时回退用 Electron 自带 Node 运行时。

当前版本：`@tt-a1i/archify-dsh` 1.2.0（skill 3.3.0）。升级方法：

```powershell
# DSH 里通过 bundle 升级（先删再装）
plugin_manager remove_bundle  @tt-a1i/archify-dsh
plugin_manager install_bundle @tt-a1i/archify-dsh@1.2.0
```

应用启动时会清掉所有 `saved: false` 的孤儿预览（应用退出、测试打断都可能留下）。

## 12. 设置与后端 API 客户端

`⋯ → 模型设置…` 打开 `SettingsDialog`，两个 tab：

| Tab | 内容 |
| --- | --- |
| 模型 | provider 列表（名称 / 模型 / base_url / 掩码 key / 默认徽章）、测试、编辑、删除、设默认 |
| 服务端 | base URL（默认 `http://127.0.0.1:8787`）、登录 / 退出登录 |

`src/api/client.ts` 是唯一的后端出口：

- base URL 和 token 都放 `localStorage`（key：`crystdo.api.base` / `.access` / `.refresh`）
- 所有请求带 `Authorization: Bearer <access>`
- 401 且 code 是 `token_expired`/`unauthorized` 时，用 refresh token 换一对新的，
  **single-flight**（并发请求只刷一次），失败就清 token 并让上层走登录
- 错误统一抛 `ApiError(status, code, message)`

登录态在 `SettingsDialog` 里按需拉取（`me()` + `providers`），没有全局 AuthContext；
后面接 `/library` 时再提升到 Provider 也不迟。

### 两个只有真机才暴露的坑

1. **CSP**：`file://` 页面的 `fetch` 走 `connect-src`，默认回落到 `default-src 'self'`，
   请求在发出前就被拒；已在 `index.html` 放行 `http://127.0.0.1:* http://localhost:* https:`
2. **Private Network Access**：`file://` 访问 `127.0.0.1` 会先发 PNA 预检，
   后端必须回 `Access-Control-Allow-Private-Network: true`，否则浏览器直接拦掉，
   服务端日志里看不到任何请求

## 13. 整库同步（`/library`）

桌面端启动时**先读本地文件**，再连后端；写入永远是「本地先成功，同步在后面」。

```
启动 → 读 data/library.json（立即显示）
     → GET /api/v1/library
         ├─ 服务端空、本地有数据 → PUT 上传（首次迁移）
         ├─ 服务端有数据        → 覆盖本地
         └─ 网络/未登录        → 保持本地，状态 pending/off

保存 → 写本地（350ms 防抖）
     → 2 秒后 PUT /library（带 base_version）
         ├─ 200 → synced
         ├─ 409 → conflict（顶部黄条：拉取服务端 / 用本地覆盖）
         └─ 失败 → pending（顶部灰条：重试同步）
```

状态机在 `src/store/sync.ts`：`off` / `syncing` / `synced` / `pending` / `conflict`。
`StoreContext` 订阅状态，向组件暴露 `syncStatus`、`syncNow`、`pullFromServer`、`overwriteServer`；
`src/components/SyncBar.tsx` 只在 `conflict` / `pending` 时出现。

登录/退出后 `SettingsDialog` 派发 `crystdo:auth-changed`，`StoreContext` 收到后重新
`initialize`——不重启应用就能从本地模式切到同步模式。

`off`（未登录）时不发任何请求，行为和没接后端时完全一样。

## 2026-12-07：面试记录与复盘结晶界面

- **入口**：侧栏「模拟面试」不再直接弹配置窗，改为首页两个 tab（开始面试 / 面试记录）
- **面试记录**：按时间倒序，显示标题、时间、题数、难度、进行中/已结束、是否有报告；点进去复用面试详情页
- **求解答**：面试页标题栏按钮，点击后流式展示「答案 / 要点 / 来源 / 追问」，结束自动刷新消息
- **复盘结晶**：已结束的面试出现「编辑报告」，弹窗编辑总分、四维、该补、做得好、复习点、成熟度、正文
- **该补进计划**：弹窗里每条「该补」旁有「→ 计划」，写入当天的 `plan_items` 并带上 `doc_id`
- **来源展示**：详情页顶部显示这次用了哪几篇文档（按 `doc_ids` 查库换标题）
- **带薄弱点**：新建面试时自动取最近一场的「该补」，勾选后作为 `focus`
- **简历**：侧栏新增简历入口，CanvasEditor 内核，属 spike 阶段，细节见 [04-resume.md](04-resume.md)

## 2026-12-08：复习模块

- **入口**：侧栏「复习」（青色卡片），路由 `/recall`
- **练习首页**：左侧模块筛选，中间题目列表（题号 / P0-P2 / 掌握度星），右侧单题笔记
- **单题笔记**：原话（一字不改）、30 秒版、展开版、掌握度，直接落库；另有两个按钮「练这道题」「复习」
- **开始练习**：右上按钮，自动选题（到期复习 → P0 → P1/P2，跳过已掌握）
- **练习页**：`/recall/:id`
  - 顶部显示本题考察点和 JavaGuide 路径
  - 「出题」→ SSE 流式题目卡（2~4 小问 + 去哪查）
  - 输入框提交原话后，展示纠错表（原话/问题/正确说法/来源）、漏了什么、30 秒版、展开版、追问
  - 底部定档按钮（☆☆☆ → ★★★），定档后出现「下一题」
- **设置**：追问深度（1 浅 / 2 面试高频 / 3 深挖）、题库范围（勾选模块）

## 2026-12-08：首次启动与模型引导

- **首次导入**：库为空时，工作台弹一次「导入 CrystDo 文档 / 从空白开始」；选择记在 `localStorage.crystdo.bootstrap.asked`
- **模型提示**：没有配置任何 provider 时，工作台顶部显示黄色提示，点「去配置」派发 `crystdo:open-settings` 事件打开设置
- **侧栏顺序**：工作台 → 模拟面试 → 学习计划 → 简历 → CodeTop → 复习 → 分区

## 2026-12-09：安装包

- 构建工具：`electron-builder`（已在 devDependencies）
- Electron 用本地 `vendor/electron`（`electronDist` 指过去），避免每次下载
- 目标：`nsis`（安装版）+ `portable`（免安装），图标 `build/icon.ico`
- 命令：`npm run dist`，产物在 `release/`
- 注意：安装包只含桌面端，后端与 MySQL 仍由 quickstart 管理
