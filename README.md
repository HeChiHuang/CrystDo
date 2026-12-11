<p align="center">
  <img src="brand/crystdo-1024.png" width="128" height="128" alt="CrystDo" />
</p>

<h1 align="center">CrystDo</h1>

<p align="center"><em>把散落各处的学习资料收进一个地方，读的时候理清结构，读完留下属于自己的东西。</em></p>

## 产品理念

名字里两个词，Cryst（结晶）和 Do（动手去做）。

把材料倒进来只是开始，真正想要的是让它们结晶。结晶不是 AI 替你写的摘要，而是你用过之后留下来的、能改变你下一次行动的东西。判断它值不值得留，我自己的标准是：里面有没有你的加工，来源能不能追回去，能不能离开原文单独看懂，还能不能当作新材料再用一次。

所以顺序是先收口，再沉淀，最后才是 AI。AI 负责整理和追问，不替你下结论。


## 现在能做什么

- 批量导入 Markdown，按「分区 → 文件夹 → 文档」整理
- 读长文：右侧大纲、全文搜索、干净的排版
- 让模型读一篇文档画出架构图，不满意可以继续对话改
- 模拟面试：按文档出题、评分，不会的题可以求解答
- 复盘结晶：把面试里的「该补」变成学习计划，下次面试带上
- 简历编辑：自由排版，导出一页 PDF
- 模型用你自己的 Key，加密存在自己的服务器上

## 快速开始

### 需要

| 依赖 | 版本 | 用途 |
| --- | --- | --- |
| [Docker Desktop](https://www.docker.com/products/docker-desktop/) | 任意较新版本 | 跑 MySQL 8.0 |
| [Go](https://go.dev/dl/) | 以 `go.mod` 的 toolchain 为准（当前 1.27） | 后端 |
| [Node.js](https://nodejs.org/) | 20+ | 桌面端 |

### 三步

```bash
git clone --recursive https://github.com/HeChiHuang/CrystDo.git
cd CrystDo

# Windows（PowerShell）
powershell -ExecutionPolicy Bypass -File .\scripts\quickstart.ps1

# macOS / Linux
chmod +x scripts/quickstart.sh && ./scripts/quickstart.sh
```

> 必须带 `--recursive`：桌面端依赖 submodule `third_party/CanvasEditor`，漏了前端起不来。

脚本会依次做：

| 步骤 | 内容 |
| --- | --- |
| 1 | 检查 docker / go / node |
| 2 | 没有 `.env` 就从 `.env.example` 生成，并自动生成 JWT 密钥、主密钥 |
| 3 | `docker compose up -d mysql`，轮询到 healthy（127.0.0.1:3307） |
| 4 | 没有 goose 就 `go install`，然后执行迁移 |
| 5 | 没有账号时提示创建第一个账号 |
| 6 | 启动后端（127.0.0.1:8787），轮询 `/healthz` |
| 7 | `npm install` 并启动桌面端 |

常用参数：

| 参数 | 作用 |
| --- | --- |
| `-CheckOnly` / `--check-only` | 只检查环境 |
| `-SkipMigrate` | 跳过迁移 |
| `-SkipUser` | 跳过建号 |
| `-SkipFrontend` | 只起后端 |
| `-NewUser` | 强制再建一个账号 |

非交互建号：

```powershell
$env:CRYSTDO_HANDLE = 'me'
$env:CRYSTDO_PASSWORD = 'your-password'
powershell -File .\scripts\quickstart.ps1
```

### 日常启动（Windows）

装好并跑通过一次之后，日常可以只双击桌面的 **CrystDo** 快捷方式；它背后是：

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\start-crystdo.ps1
```

脚本会检查 Docker、启动 MySQL、拉起后端（隐藏窗口），再打开桌面端。

### 停止与重启

```bash
docker compose stop     # 停 MySQL（数据保留）
docker compose up -d    # 再起
# 后端和桌面端在各自的终端里 Ctrl+C
```

### Windows 安装包（可选）

不想装 Node 的人，可以直接用安装包。两种方式：

```powershell
cd CrystDo-frontend-desktop
npm install
npm run dist
```

产物在 `CrystDo-frontend-desktop/release/`：

| 文件 | 用途 |
| --- | --- |
| `CrystDo Setup x.y.z.exe` | 安装版（可选目录、建桌面快捷方式） |
| `CrystDo x.y.z.exe` | 免安装便携版 |

> 安装包只是**桌面端**。后端和 MySQL 仍要在本机跑（`quickstart.ps1 -SkipFrontend` 可以只起后端），安装后第一次启动同样需要配置模型。

## 常见问题

**前端黑屏 / 打不开文档页**

多半是重新构建后旧的分块文件被删了。重启桌面端即可；应用里已加自动刷新兜底。

**前端起不来，提示找不到 `sketching-*`**

submodule 没拉：

```bash
git submodule update --init --recursive
```

**Docker 报 3307 被占用**

本机已有 MySQL 占用了 3307。改 `compose.yaml` 里的端口映射，或先停掉本机 MySQL。

**`goose` 找不到**

脚本会自动 `go install github.com/pressly/goose/v3/cmd/goose@v3.24.0`；也可以自己装好后重跑。

**重跑脚本后模型 Key 解不开了**

不要重新生成 `CRYSTDO_MASTER_KEY`。主密钥变了，已保存的 API Key 无法解密。脚本检测到库里已有账号、而 `.env` 缺密钥时会直接报错退出，这时请填回原来的密钥。

**端口一览**

| 端口 | 服务 |
| --- | --- |
| 8787 | 后端 API |
| 3307 | MySQL |
| 5173 | 前端开发服务器（仅 `vite dev` 时） |
| 3000 | Grafana（可选监控） |
| 9090 | Prometheus（可选监控） |

> 默认只监听 `127.0.0.1`，**不要直接把 8787 暴露到公网**；对外访问请加反向代理和 HTTPS。

## 目录

| 路径 | 是什么 |
| --- | --- |
| [`CrystDo-frontend-desktop/`](CrystDo-frontend-desktop/) | Electron 客户端，写作与阅读的主场 |
| [`CrystDo-frontend-web/`](CrystDo-frontend-web/) | 浏览器里的阅读入口 |
| [`CrystDo-frontend-mobile/`](CrystDo-frontend-mobile/) | 手机端 PWA，装在自己 iPhone 上，断网能读能写 |
| [`CrystDo-server/`](CrystDo-server/) | Go 写的自托管后端：账号、笔记同步、模型代理 |
| [`CrystDo-One/`](CrystDo-One/) | 设计文档：架构、数据模型、鉴权与两端的取舍记录 |

各子项目的具体说明见各自的 `README.md`。

<p align="center">
  <img src="brand/crystdo-mark-small.svg" width="40" height="40" alt="CrystDo" />
</p>
