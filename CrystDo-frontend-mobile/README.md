# CrystDo-frontend-mobile

CrystDo 的手机端：一个**装在自己 iPhone 上的 PWA**（不上架 App Store）。
数据存在手机本地，装好之后断网也能打开、能读能写。

> 只想把它装到手机上用？看 **[install-on-phone.md](install-on-phone.md)** —— 那篇是照着做就行的步骤，
> 不含开发内容。下面这篇是给改代码的人看的。

## 为什么是 PWA 而不是原生 App

构建 iOS 原生包必须有 macOS + Xcode，本机是 Windows；另外免费签名 7 天过期、
App Store 要 $99/年。而「只给自己用、不上架」这个前提，恰好把 PWA 唯一的缺点
（没有商店入口）也消掉了。

代价是：没有 Share Extension、不能从「文件」App 里直接打开 .md、编辑器体验不如原生。
真到了忍不了的那天再换 Capacitor，但那时要先有一台 Mac。

## 跑起来

```bash
npm install
npm run dev        # 开发，http://<内网IP>:5184
npm run build      # 产物在 dist/
npm run serve      # 用自带静态服务器跑 dist，0.0.0.0:4173
```

`serve.mjs` 是零依赖的静态服务器。不用 `vite preview` 是因为 Vite 6+ 会拦截
不在 `allowedHosts` 里的域名，通过隧道/反代访问会直接 403。

## 装到 iPhone

**关键前提：必须从一个 HTTPS 地址打开一次。**
纯局域网的 `http://192.168.x.x` 虽然也能「添加到主屏幕」，但没有 Service Worker，
装完等于一个书签，断网就白屏。Service Worker 只在安全上下文里注册。

三条给手机一个 HTTPS 地址的路子：

| 方式 | 稳定 | 费用 | 说明 |
| --- | --- | --- | --- |
| Cloudflare 临时隧道 | ❌ 每次变 | 免费 | `cloudflared tunnel --url http://127.0.0.1:4173`，装完就能扔 |
| Tailscale | ✅ 固定域名 | 免费 | `tailscale serve --bg http://localhost:4173`，私有，只有自己设备能访问 |
| 静态托管（Vercel / Netlify） | ✅ 固定域名 | 免费 | 把 `dist/` 传上去即可，**但站点是公开的**（里面只有示例数据，笔记在手机本地） |

装好之后，即使那个地址失效了，**已经装上的应用照样能用**——它从缓存启动，
数据在手机的 localStorage 里。地址只在「安装」和「以后更新」时需要。

安装步骤（Safari，不是微信/Chrome 内嵌浏览器）：

1. Safari 打开上面的 HTTPS 地址
2. 点底部「分享」→「添加到主屏幕」
3. 主屏上出现 **CrystDo**，图标是深色底上的蓝色 C
4. 从主屏打开一次，等页面加载完（这时 Service Worker 开始缓存）
5. 打开飞行模式再点一次图标，能正常显示就说明离线可用了

## 数据在哪

- 存在**这台手机的 localStorage**（key `hl.data.v1`），不上传任何服务器
- 和桌面端的 `data/library.json` **是两份独立数据**，目前靠「备份 / 导入」互通
- 抽屉底部「备份」会调系统分享面板，可以「存储到文件」或 AirDrop 给自己
- iOS 清除 Safari 数据 / 删除应用会把数据一起清掉，**先备份**

> 后端 `/library` 快照接口已经就绪（`GET/PUT /api/v1/library`），手机端**还没接**。
> 接上之后两端才是同一份数据，在那之前「备份 / 导入」是唯一的桥。

## 和网页版（CrystDo-frontend-web）的关系

代码是从网页版复制过来再改的，逻辑层（`types` / `store` / `lib` / `seed`）基本一致，
组件层按手机重写了。两个项目各自独立，改一边不影响另一边。

## 已知限制

- localStorage 上限约 5MB，正文多了会写不进去（会在控制台 warn，不报错）
- 编辑器是纯 textarea，没有语法高亮、没有工具栏
- 架构图（`data/diagrams` 里那些 archify HTML）在手机端还没有入口
