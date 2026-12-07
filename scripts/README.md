# CrystDo 一键启动（Windows PowerShell）

需要：Docker Desktop、Go 1.22+、Node.js 20+。

```powershell
git clone --recursive https://github.com/HeChiHuang/CrystDo.git
cd CrystDo
powershell -ExecutionPolicy Bypass -File .\scripts\quickstart.ps1
```

脚本会依次做：

1. 检查 docker / go / node
2. 没有 `.env` 就从 `.env.example` 复制，并自动生成 JWT 密钥与主密钥
3. `docker compose up -d mysql`，等它 healthy
4. 安装 goose（没有的话）并执行迁移
5. 没有账号时创建第一个账号（交互输入）
6. 构建并启动后端，等 `/healthz` 通过
7. `npm install` 并启动桌面端

可选参数：

| 参数 | 作用 |
| --- | --- |
| `-CheckOnly` | 只检查环境，不启动任何东西 |
| `-SkipMigrate` | 跳过数据库迁移 |
| `-SkipUser` | 跳过创建账号 |
| `-SkipFrontend` | 只起后端 |
| `-NewUser` | 强制新建一个账号 |

非交互建号（CI 或远程）：

```powershell
$env:CRYSTDO_HANDLE = 'me'
$env:CRYSTDO_PASSWORD = 'your-password'
powershell -File .\scripts\quickstart.ps1
```

## 说明

- 后端用 `go run ./cmd/api serve` 启动，不往仓库目录写 exe（有些机器会拦）
- 迁移需要 goose；脚本没有就 `go install github.com/pressly/goose/v3/cmd/goose@v3.24.0`
- **已有数据库时脚本不会重新生成密钥**：如果库里已有账号但 `.env` 缺 `CRYSTDO_JWT_SECRET` / `CRYSTDO_MASTER_KEY`，脚本会直接报错退出。主密钥变了，已保存的模型 API Key 会解不开
- 前端依赖 submodule（CanvasEditor），首次 clone 要 `--recursive`
- macOS / Linux 用 `scripts/quickstart.sh`，参数是 `--check-only` / `--skip-migrate` / `--skip-user` / `--skip-frontend`
