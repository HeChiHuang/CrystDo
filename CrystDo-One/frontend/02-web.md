# 网页版架构

> 目录：`CrystDo-frontend-web/`　状态：**搁置**（代码和依赖保留，不继续开发）

## 1. 为什么搁置

网页版是第一版实现，后来用户改主意要做 Windows 客户端（"网页端很丑，换客户端"），
主线迁到 Electron。网页版保留着，作为"在浏览器里快速看一眼"的备选。

## 2. 技术栈

与桌面端同源，方便以后复用组件：

| 层 | 选择 |
| --- | --- |
| 框架 | React 19 + TypeScript |
| 构建 | Vite 8 |
| 路由 | react-router-dom 7 |
| 样式 | Tailwind CSS v4 |
| Markdown | react-markdown + remark-gfm + rehype-slug + github-slugger |
| 存储 | `localStorage["hl.data.v1"]` |

没有后端、不需要登录，纯静态站点。

## 3. 数据

和桌面端共用同一个 `AppData` 结构（profile + sections 树 + contents 字典）：

- 存 `localStorage["hl.data.v1"]`
- 右上角 `⋯` 导出 JSON / 导入 JSON / 重置为示例数据
- 首次打开没有数据时落 `src/seed/` 的 14 篇示例

`src/store/storage.ts` 里的 `loadData` / `saveData` 是唯一 I/O 出口——
这也是当初设计时特意留的"将来接后端只改这两个函数"的缝。

## 4. 与桌面端的差异

| | 网页版 | 桌面端（主线） |
| --- | --- | --- |
| 外壳 | 浏览器 + 地址栏 | Electron 无边框 + 自绘标题栏 |
| 存储 | localStorage | `data/library.json` 文件 |
| 布局 | 卡片式，偏松 | 列表式，一行一篇，偏紧 |
| 字号 | 正文 15.5px | UI 13px / 正文 14px |
| 顶部 | `TopBar`（搜索 + 菜单） | `TitleBar`（拖拽区 + 窗口按钮） |
| Markdown 组件 | `MarkdownBody` | `MarkdownView`（lazy 包装） |
| 状态 | 已搁置 | 主线 |

功能上两边基本对齐：分区管理、无限层目录、文档阅读 + 大纲、编辑预览、标签筛选、
`Ctrl+K` 搜索、导入 .md、亮暗主题。

## 5. 复活计划（真要做的时候）

### 第一步：接后端

1. `storage.ts` 的 `loadData` 改成 `GET /api/v1/library`，`saveData` 改成 `PUT /api/v1/library`
2. 加登录页 + token 存储
3. 组件层不动——API 返回的就是 `AppData` 形状

### 第二步：token 存哪

- 现在：`localStorage`（XSS 风险自担）
- 更稳：`HttpOnly` cookie + `SameSite=Lax` + CSRF token，需要后端支持 cookie 模式
- 两条路都行，取决于要不要和桌面端共用一套 Bearer token

### 第三步：部署

- 与 API 同源部署：Go 直接 serve 静态文件，完全不需要 CORS
- 或 Caddy 反代：`/` 指向静态文件，`/api` 转发到 Go

### 注意

- localStorage 有 5 MB 上限，正文多了会写不进去（现在只有 seed 数据，还没到）
- 浏览器隐私模式下 localStorage 可能不可用，需要兜底提示
- 浏览器里没有 `window.hl`，`storage.ts` 已经自动走 localStorage 分支，不用改

## 6. 为什么不删掉它

- 组件（`ui.tsx`、`Sidebar`、`BrowsePage`）是可复用的参考实现
- 以后想"在手机浏览器里看自己的库"，这就是最快的起点
- 代码量不大（src 约 20 个文件），留着不碍事
