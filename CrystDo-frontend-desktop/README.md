# CrystDo 桌面版（Windows）

自用学习库的 Windows 客户端。和网页版的区别：

| | 网页版 `frontend/` | 桌面版 `desktop/`（当前） |
| --- | --- | --- |
| 底座 | 浏览器 | **Electron 45**（和 DeepSeek 客户端同款） |
| 窗口 | 有浏览器地址栏 | 自绘标题栏 + 原生窗口按钮 |
| 数据 | localStorage | **`data/library.json` 文件**，可备份、可进 git |
| 密度 | 卡片式，偏松 | 列表式，一行一篇，偏紧 |
| 字体 | 15.5px 正文 | 13px UI / 14px 正文，Segoe UI Variable |
| 状态 | 已搁置 | 主线 |

## 跑起来

```bash
cd C:\CrystDo\CrystDo-frontend-desktop
npm install          # 第一次
npm run dev          # 起 Vite + Electron，带热更新
```

改完代码要出「像真的一样」的包：

```bash
npm run build        # tsc + vite build → dist/
npm run start        # 用 dist/ 启动 Electron（不依赖 dev server）
```

## 数据在哪

- 开发时：`C:\CrystDo\data\library.json`
- 打包后：`%APPDATA%\crystdo-desktop\data\library.json`
- 窗口大小记在同一个目录的 `window.json`

界面上：标题栏 `⋯` → **打开数据目录** 会直接在资源管理器里打开。
写入是「先写 .tmp 再改名」，写到一半崩溃不会把数据写坏。

## 快捷键

| 键 | 作用 |
| --- | --- |
| `Ctrl + K` | 全局搜索（标题 / 标签） |
| `Ctrl + S` | 编辑模式下保存 |
| `F12` | 开发者工具（仅开发模式） |
| 标题栏双击 | 最大化 / 还原 |

## 代码结构

```
electron/
  main.js        主进程：窗口、IPC、读写 data/library.json
  preload.js     只暴露白名单 API 给页面（没有 nodeIntegration）
scripts/
  dev.mjs        起 Vite → 用 dev server 地址启动 Electron
  start.mjs      清掉环境变量后直接启动 Electron
src/
  App.tsx        窗口骨架：标题栏 + 侧栏 + 路由
  components/
    TitleBar.tsx     自绘标题栏（拖拽区、搜索、窗口按钮）
    Sidebar.tsx      头像 / ID / 签名 + 可编辑分区
    BrowsePage.tsx   目录列表（一行一项）+ 标签筛选 + 导入 .md
    DocPage.tsx      Markdown 阅读 + 右侧大纲 + 编辑
    SearchDialog.tsx 命令面板式搜索
    ui.tsx           按钮 / 下拉 / 弹窗 / 图标，全部手写
  store/
    StoreContext.tsx 所有增删改
    storage.ts       通过 IPC 读写文件，读不到就回落到示例数据
  seed/          14 个真实 .md，作为首屏数据
```

## 性能约定（按 vercel-react-best-practices 落地）

这些是有意为之的结构，改动前先看一眼原因：

| 位置 | 做法 | 原因 |
| --- | --- | --- |
| `components/MarkdownView.tsx` | `lazy()` 包住 `MarkdownBody` | react-markdown 全家桶 165 KB，首页列表用不到 |
| `App.tsx` | 路由级 `lazy()` 加载 `DocPage` | 同上，只在打开文档时才下载 |
| `BrowsePage` 的 `preloadDocPage` | 鼠标移到文档行上就 `import()` | 点进去时 chunk 已就绪，感觉不到加载（bundle-preload） |
| `DocPage` 的 `key={doc.id}` | 换文档靠 remount 重置状态 | 不用在 effect 里 setState 做「响应 props 变化」 |
| `SearchDialog` | `useDeferredValue(query)` | 按键先上屏，过滤让路 |
| `BrowsePage` | `collectTags` / `flattenDocs` 包 `useMemo` | 这两个都要遍历整棵树，不能每次渲染重算 |
| `.hl-row` | `content-visibility: auto` | 屏外的行不参与渲染，行高固定 32px 所以滚动条不抖 |

构建产物（`npm run build`）：

```
dist/assets/index-*.js        340 KB  (gzip 115 KB)   ← 首屏
dist/assets/DocPage-*.js        9 KB  (gzip 3.6 KB)   ← 打开文档时
dist/assets/MarkdownBody-*.js 165 KB  (gzip  50 KB)   ← 打开文档时
```

拆分前是单包 511 KB（gzip 166 KB）。如果以后有人把 `MarkdownBody` 改回静态 import，首屏会立刻涨回去。

## 安装 Electron（手动，官方包）

这个项目**不再从 npm 自动下载 Electron**（npm 的 `electron` 包会在 postinstall 时
去 GitHub 拉 100+ MB 的二进制，国内经常拉不动，缓存在工作区外还会被拦）。

改成手动放官方包：

1. 打开官方发布页 <https://releases.electronjs.org/>，选 Windows x64 版本
   **必须用 44.7.0**：45.6.0 在这台机器上一启动就 `0xC0000005`（访问冲突），换了
   `--disable-gpu`、`--disable-crash-reporter`、`--single-process` 都一样崩
2. 下载 `electron-v44.7.0-win32-x64.zip`，**解压到**
   `C:\CrystDo\CrystDo-frontend-desktop\vendor\electron\`
   解压完这个目录里应该**直接**能看到 `electron.exe`、`resources.pak`、`locales\` 等
3. 验证：

   ```powershell
   # 这台机器全局设了 ELECTRON_RUN_AS_NODE=1，不先清掉的话
   # electron.exe --version 会打印 Node 的版本号，而不是 Electron 的
   $env:ELECTRON_RUN_AS_NODE=$null
   .\vendor\electron\electron.exe --no-sandbox --version   # 应输出 v44.7.0
   npm run doctor                                          # electron binary 那一行应指向 vendor 目录
   ```

`scripts/launch.mjs` 会**优先**用 `vendor/electron/electron.exe`，找不到才退回 `node_modules`。
`vendor/` 已经写进 `.gitignore`，不会被提交。

## 窗口没弹出来时

先跑自检：

```bash
npm run doctor
```

它会依次报告：Node 版本、electron.exe 路径、`--version` 能否启动、加 `--no-sandbox` 能否启动、data 目录可不可写、dist 有没有构建。
**最后一行 verdict 就是结论**，把整段输出发回来最快。

这台机器（Windows 11 25H2 / build 26200）上已经实测：**不关 Chromium 沙箱，Electron 任何版本都起不来**
（45.6 和 44.7 都是 `0x80000003`；`--disable-gpu-sandbox`、`--disable-gpu` 单独加也没用，只有 `--no-sandbox` 可以）。
豆包、哔哩哔哩、抖音的 Windows 客户端同样带 `--no-sandbox`，属于常规妥协。

**另一个坑：profile 目录不能放 `%APPDATA%`**。44.7.0 用默认的
`C:\Users\<你>\AppData\Roaming\crystdo-desktop` 会直接 `0xC0000005` 崩溃，
换成项目里的 `.electron-profile\` 就正常。`scripts/dev.mjs` 和 `scripts/start.mjs`
已经自动传 `--user-data-dir=<项目>\.electron-profile`，这个目录已 gitignore。

**还有：旧实例会占着单实例锁**。如果日志里出现
`another instance is running (or a stale lock)`，说明有上一个 Electron 进程没退干净，
任务管理器里结束掉（或重启）即可。开发时因为 profile 在项目里，多开互不影响。

`scripts/launch.mjs` 因此做成两段式：

1. 先探测 `--version`，崩了就自动加 `--no-sandbox`
2. 如果第一段仍然 15 秒内非 0 退出，自动用
   `--no-sandbox --disable-gpu --disable-crash-reporter` 再试一次

两段都挂才会打印提示，那时候把从 `[launch]` 到 `[hl]` 的全部输出发回来。

## 环境备忘（踩过的坑）

0. **`localhost` 在你这台机器上会先解析到 IPv6 的 `::1`，但 Vite 只监听 IPv4**，所以 `npm run dev` 里窗口会报「localhost 拒绝连接」。
   已经两头都钉死成 `127.0.0.1`：`vite.config.mts` 的 `server.host`、`scripts/dev.mjs` 里传给 Electron 的 URL。
   **不要顺手改回 `localhost`。**

0.5. **窗口改用 `show: true` 直接显示**。之前用 `show: false` + 等 `ready-to-show` 再 `show()`，
   一旦加载异常这个事件不触发，窗口会一直藏着，表现就是「什么都没弹出来」——这类问题不该让用户去猜。

1. **Electron 不再由 npm 安装**：`package.json` 里没有 `electron` 依赖了（见上面「安装 Electron」一节）。
   如果哪天看到 `npm install` 又开始拉几百 MB，说明有人把它加回了 devDependencies。

2. **`ELECTRON_RUN_AS_NODE=1` 是全局设着的**：这台机器上有这个变量，它会让 `electron.exe` 退化成纯 Node，于是 `require('electron')` 拿不到 `ipcMain`，一启动就报 `Cannot read properties of undefined (reading 'handle')`。`scripts/dev.mjs` 和 `scripts/start.mjs` 里已经在 spawn 前把它删掉了，**不要绕过这两个脚本直接 `electron .`**。

3. **`lightningcss-win32-x64-msvc` 要单独装**（Tailwind v4 的原生依赖），已写进 devDependencies。

4. **npm 缓存已经回默认位置**（`%LOCALAPPDATA%\npm-cache`）。曾经因为沙箱限制被挪进工作区，现已清理。

5. **主题脚本改成了独立文件** `public/theme-boot.js`。原来写在 `index.html` 里的内联脚本
   被 CSP（`script-src 'self'`）拦掉了，控制台会报
   `Executing inline script violates the following Content Security Policy`。
   独立文件是同步加载的，照样能在首帧前把主题定下来。

## 还没做

- **打包成安装包**：需要加 `electron-builder`，出一份 `.exe` + 开始菜单快捷方式
- **托盘图标 + 关闭到托盘**：DeepSeek 客户端有，`resources\tray.ico` 那种
- **拖拽 .md / .docx 进窗口**：现在只能点「导入 .md」
- **docx / pdf 解析**：需要后端或本地解析库
- **自动更新**：`app-update.yml` + `electron-updater`
