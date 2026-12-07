# 手机端（PWA）

> 目录：`CrystDo-frontend-mobile/`　状态：可跑，装在自己的 iPhone 上用，不上架
> 运行说明见 [项目 README](../../CrystDo-frontend-mobile/README.md)

## 1. 定位

桌面端是写作主场，手机端只解决两件事：**在外面读得起来、想记的时候记得进去**。
不追求和桌面端功能对齐。

## 2. 为什么是 PWA

先看看「做一个 iOS 原生 App」的真实成本：

| 路线 | 需要 Mac | 签名 | 上架 |
| --- | --- | --- | --- |
| PWA | 否 | 不需要 | 不需要 |
| Capacitor 真机签名 | **是** | 免费 ID，**7 天过期** | 不要 |
| TestFlight | **是** | $99/年 | 内部测试免审核 |
| App Store | **是** | $99/年 | 要审核 |

构建 iOS 包必须有 Xcode，Xcode 只有 macOS 版——这是硬约束，不是偏好。
而「只自己用 + 不上架」把原生唯一的优势（商店分发）去掉了，
于是 PWA 成为成本最低、且唯一能在 Windows 上完成的路。

换来的限制：没有 Share Extension、不能从「文件」App 直接打开 .md、
编辑器是 textarea。真忍不了再换 Capacitor，但前提是先有 Mac。

## 3. 代码从哪来

从 `CrystDo-frontend-web` 复制后改造（不是共享代码，两个项目各自独立）：

| 层 | 复用情况 |
| --- | --- |
| `types.ts` / `lib/*` / `seed/*` | 原样复用 |
| `store/storage.ts` / `StoreContext.tsx` | 微调（iOS 落盘兜底、Web Share 备份） |
| `components/*` | 布局按手机重写，`ui.tsx`/`Avatar`/`MarkdownBody` 基本保留 |
| 桌面端的 `api/client.ts`、`SettingsDialog` | 没带过来，等 `/library` 做完再接 |

## 4. 几个关键决定

### 4.1 HashRouter 而不是 BrowserRouter

`#/s/xxx/d/yyy` 这种地址，任何静态托管都不需要配 rewrite 规则。
装到主屏之后从缓存直接启动，也不会因为「服务器没这一页」而 404。

### 4.2 整页滚动，不用内层滚动容器

网页版把内容放在 `overflow-y-auto` 的 `div` 里。iOS 上这种嵌套滚动会出现：
键盘弹起后位置错乱、外层和内层抢手势、`100%` 高度链断裂。
改成「文档本身滚动 + `position: sticky` 表头」之后，惯性、回弹、地址栏收起都是系统行为。

代价：正文里的大纲滚动高亮要监听 `window` 而不是某个 ref。

### 4.3 抽屉 + 底部弹层，替代侧栏 + 居中弹窗

手机宽度装不下固定 272px 侧栏，也不适合居中弹窗。
一级导航换成左侧抽屉（分区 + 资料 + 数据管理），表单换成底部 sheet。

### 4.4 Service Worker 手写，不引 workbox

需求只有「装好之后断网能开」：

- 页面导航：**网络优先**，失败回退缓存里的 `index.html`
- 同源静态资源：**缓存优先**（文件名带 hash，不会有旧代码问题）

不引 `vite-plugin-pwa` 是为了让 `npm install` 少一层依赖、构建可离线复现。
改了产物记得把 `public/sw.js` 里的 `CACHE` 版本号 +1。

### 4.5 备份走 Web Share，不走 `<a download>`

iOS 装成主屏应用之后没有下载目录，`a[download]` 经常静默失败。
`navigator.canShare({ files })` 可用时走系统分享面板（存储到文件 / AirDrop / 发给自己），
否则回退到下载。

### 4.6 落盘兜底加 `pagehide` + `visibilitychange`

`beforeunload` 在 iOS 上基本不触发（切后台、上滑杀进程都不触发），
只靠它会在「写完立刻切微信」时丢掉最后一次编辑。

## 5. 数据边界

**手机端目前是一份独立的数据**，存在 localStorage（`hl.data.v1`），和桌面端的
`data/library.json` 不通。互通靠抽屉里的「备份 / 导入」手动搬。

后端的 `/library` 快照接口（`GET/PUT /api/v1/library`，`If-Match` + 409）已经写完，
手机端还没接。在接上之前，手机端是唯一的写入方，所以不需要一致性设计；
接上之后就要按桌面端那套「版本对不上就 409」处理。

已知风险：localStorage 约 5MB 上限，写满时 `saveData` 只 warn 不报错。
正文量上来之前要换成 IndexedDB。

## 6. iOS 上踩过 / 绕过的坑

| 坑 | 处理 |
| --- | --- |
| Service Worker 只在 HTTPS 注册 | 安装必须走 HTTPS 源（隧道 / Tailscale / 静态托管） |
| 输入框字体 <16px 会放大整个页面 | 全局把 `input/textarea` 钉在 16px |
| 没有 hover，`group-hover` 等于永远不可见 | 行内操作按钮常显，`hover:` 全部补 `active:` |
| `100vh` 在地址栏/键盘下算错 | 用 `dvh` |
| 键盘弹起后 `position: fixed` 编辑区错位 | 编辑区走正常文档流，不用 fixed |
| 刘海 / Home 指示条 | `viewport-fit=cover` + `pt-safe` / `pb-safe` / `pb-sheet` |
| `beforeunload` 不触发 | `pagehide` + `visibilitychange` |

## 7. 路线图

| 阶段 | 内容 | 状态 |
| --- | --- | --- |
| M1 | 手机布局、PWA 安装、离线缓存、本地读写 | ✅ |
| M2 | 接后端 `/library`，和桌面端共用一份数据 | ⬜ 接口已就绪（`GET/PUT /api/v1/library`） |
| M3 | localStorage → IndexedDB；正文搜索进内容 | ⬜ |
| M4 | 架构图入口、分享扩展（需 Capacitor） | ⬜ 看需要 |
