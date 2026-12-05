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
└───────────────┬───────────────────────────────┘
                │ IPC（白名单，9 个通道）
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
└───────────────────────────────────────────────┘
```

安全设置：`contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`、
`frame: false`（自绘标题栏）、`show: true`（不依赖 `ready-to-show`，加载失败也能看见报错页）。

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
public/         theme-boot.js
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
