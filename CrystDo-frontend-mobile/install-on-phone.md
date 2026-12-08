# 装到手机上

照着做，十分钟内能在 iPhone 主屏上得到一个 CrystDo 图标，断网也能打开。
不用 App Store，不用开发者账号，不用数据线。

> **首选 GitHub Pages**：地址固定是 `https://hechihuang.github.io/CrystDo/`，
> 永久、免费、电脑不用开机。需要先在仓库里开一次 Pages（见第一步 A，一次性）。
> 装好之后即使断网也能用，应用会从手机缓存启动。

---

## 第一步：拿到一个 HTTPS 地址

iPhone 只允许从 **HTTPS** 地址安装（局域网 `http://192.168.x.x` 装出来的东西
断网就白屏，因为它注册不了离线缓存）。

四种方式。**首选 A**，其余是备选。

### A. GitHub Pages（推荐：固定地址，电脑不用开机）

地址是固定的：

```
https://hechihuang.github.io/CrystDo/
```

**一次性设置**（只做一次）：

1. 打开仓库设置页：<https://github.com/HeChiHuang/CrystDo/settings/pages>
2. **Source** 选 `Deploy from a branch`
3. **Branch** 选 `gh-pages`，目录保持 `/ (root)`
4. 点 **Save**，等 1~2 分钟

之后每次改完代码，在仓库根目录跑：

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\deploy-pages.ps1
```

### B. 临时隧道（最快，但地址会变）

```powershell
cd CrystDo-frontend-mobile
npm run build
npm run serve          # 另开一个终端窗口，保持运行

# 再开一个终端
C:\CrystDo\.tools\cloudflared.exe tunnel --url http://127.0.0.1:4173
```

输出里会有一行 `https://xxxx-xxxx.trycloudflare.com`，这就是地址。
**电脑和终端必须一直开着**，等手机装完再关。

### C. Tailscale（固定地址，只给自家设备）

电脑和手机都装 Tailscale，登录同一个账号，然后：

```powershell
tailscale serve --bg http://localhost:4173
```

地址形如 `https://你的电脑名.xxxx.ts.net`，**不会变**，以后更新也用它。

### D. Vercel / Netlify（固定地址，不需要电脑开机）

把 `npm run build` 产出的 `dist/` 整个目录拖到 Vercel 或 Netlify 上，
会得到一个固定的 `https://xxx.vercel.app` 地址。

⚠️ 这种方式站点是**公开**的。里面只有示例数据，你的笔记存在手机本地，不会上传。

---

## 第二步：添加到主屏幕

**必须用 Safari**，微信 / QQ / Chrome 的内嵌浏览器都没有这一项。

1. Safari 打开第一步拿到的地址
2. 点底部中间的 **分享按钮**（方框 + 向上箭头）
3. 面板往下滑，找到 **「添加到主屏幕」**
4. 右上角点 **「添加」**

主屏上就会出现 **CrystDo**，深色底 + 蓝色 C 的图标。

## 第三步：先打开一次

从**主屏图标**打开（不是从 Safari 标签页），等页面完全加载出来。

这一步是把网页缓存到手机上。做完之后：

- 打开飞行模式，再点一次图标
- 还能正常显示 → 离线可用，装成功了

---

## 第四步：把电脑上的笔记导进来

手机和电脑目前是两份独立数据，靠导出 / 导入互通。

### 1. 电脑上导出

CrystDo 桌面端 → 右上角 **「⋮」** → **「导出 JSON 备份」**
文件会存到 `下载` 文件夹，形如 `crystdo-2026-12-07.json`。

### 2. 传到手机

微信电脑版 → 发给 **「文件传输助手」** → 手机微信点开这个文件 →
右上角 **「…」** → **「用其他应用打开」** → **「存储到"文件"」**。

> 微信里找不到「用其他应用打开」的话，改用邮件：把 JSON 发给自己，
> iPhone 邮件里长按附件 → 存储到文件。

### 3. 在手机上导入

CrystDo → 左上角 **☰** → 底部 **「导入」** → 选刚存的 JSON →
弹窗里点 **「覆盖导入」**。

⚠️ **导入是整库覆盖**。手机上已有的内容会被电脑那份替换掉，反过来也一样。
所以手机端适合「以看为主」，别在手机上写太多再导入。

---

## 平时怎么用

| 想做的事 | 怎么做 |
| --- | --- |
| 看笔记 | 点主屏图标，直接进 |
| 搜索 | 右上角放大镜，搜标题和标签 |
| 切换分区 | 左上角 ☰ |
| 改阅读进度 / 标签 | 文档页里直接点 |
| 写 / 改正文 | 文档页右上角铅笔，写完点「保存」 |
| 备份手机上的数据 | ☰ → 底部「备份」→ 存到「文件」或 AirDrop |

## 常见问题

**找不到「添加到主屏幕」**
- 不是 Safari → 换 Safari 打开
- 在用无痕浏览 → 换成普通标签页
- 分享面板没滑到底 → 继续往下滑

**装上之后打不开 / 一片空白**
- 安装时那个地址已经失效了 → 重新起一次地址，重新添加
- 没联网且从没成功打开过 → 需要先联网打开一次完成缓存

**输入文字时页面被放大**
这是 iOS 对小于 16px 输入框的自动缩放，本应用已经钉死 16px，不该出现；
如果出现了，说明加载到的是旧缓存版本。

**笔记会不会丢**
会。删掉主屏图标、清理 Safari 数据、换手机，都会让数据消失。
**定期在 ☰ →「备份」里导出一份**。

---

## 更新版本

### 用 GitHub Pages（推荐）

改完代码后，在仓库根目录跑一条命令：

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\deploy-pages.ps1
```

脚本会做四件事：以 `/CrystDo/` 子路径构建 → 检查资源路径没写错 →
生成一个只含 `dist/` 的提交 → 强推 `gh-pages` 分支。

等 1 分钟左右，手机上重新打开图标就是新版，**不用删除重装**。

> 执行策略报「未对文件进行数字签名」是 Windows 的默认限制，
> 用上面的 `-ExecutionPolicy Bypass` 就行，不需要改系统设置。

### 用 Tailscale / Vercel

```powershell
npm run build
```

然后把新产物同步过去（Tailscale 直接指向 `dist/`；Vercel 是重新拖一次）。
手机上重新打开就是新版。

### 用临时隧道

```powershell
npm run build
```

地址会变，等于换了一个网站，只能重新安装，而且新装的 App 里没有旧数据
—— 所以长期用请选前面两种。
