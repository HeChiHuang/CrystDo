# 本地 MySQL（Docker）从零配置

按顺序复制粘贴即可。全部在 `C:\CrystDo` 下执行。

## 0. 前置

Docker Desktop 已启动，验证：

```powershell
docker version
```

能打印 `Server: Docker Engine` 就行。

## 1. 配置文件

两个文件已经准备好，不用改：

- [`compose.yaml`](../../compose.yaml) —— MySQL 8.0.43，宿主端口 **3307**，utf8mb4，UTC，命名卷存数据
- [`.env.example`](../../.env.example) —— 密码模板

生成 `.env` 并改密码：

```powershell
cd C:\CrystDo
Copy-Item .env.example .env
notepad .env
```

`.env` 长这样，把两个 `change-me-*` 换成自己的：

```ini
MYSQL_ROOT_PASSWORD=你的root密码
MYSQL_DATABASE=crystdo
MYSQL_USER=crystdo
MYSQL_PASSWORD=你的应用密码
```

> 密码只在**容器第一次初始化**时生效。以后改 `.env` 不会改库里的密码，要重置见第 6 节。

## 2. 启动

```powershell
cd C:\CrystDo
docker compose up -d
```

第一次会拉镜像（约 200 MB）。等健康检查通过：

```powershell
docker compose ps
```

STATUS 显示 `Up (healthy)` 即可（大约 10～20 秒）。

## 3. 验证

```powershell
docker exec -it crystdo-mysql mysql -ucrystdo -p -e "SELECT VERSION() AS v, @@character_set_server AS cs, @@collation_server AS coll, @@time_zone AS tz; SHOW DATABASES;"
```

期望：

```
8.0.43   utf8mb4   utf8mb4_0900_ai_ci   +00:00
crystdo
```

## 4. 连接串

输错端口是这里最常见的坑：**宿主端口是 3307**，容器里才是 3306。

```
crystdo:你的应用密码@tcp(127.0.0.1:3307)/crystdo?parseTime=true&loc=UTC&charset=utf8mb4
```

对应环境变量：

```powershell
$env:CRYSTDO_DB_DSN='crystdo:你的应用密码@tcp(127.0.0.1:3307)/crystdo?parseTime=true&loc=UTC&charset=utf8mb4'
```

## 5. 建表（迁移）

迁移文件：[`../migrations/0001_init.sql`](../migrations/0001_init.sql)。
goose 已装在工作区工具链里：`C:\CrystDo\.tools\gopath\bin\goose.exe`。

```powershell
$dsn = 'crystdo:你的应用密码@tcp(127.0.0.1:3307)/crystdo?parseTime=true&charset=utf8mb4'
C:\CrystDo\.tools\gopath\bin\goose.exe -dir C:\CrystDo\CrystDo-server\migrations mysql $dsn up
C:\CrystDo\.tools\gopath\bin\goose.exe -dir C:\CrystDo\CrystDo-server\migrations mysql $dsn status
```

成功时输出 `OK 0001_init.sql`。验证表：

```powershell
docker exec -it crystdo-mysql mysql -ucrystdo -p crystdo -e "SHOW TABLES;"
```

应有：`doc_contents`、`nodes`、`node_tags`、`sections`、`tags`、`users`（外加 goose 自己的 `goose_db_version`）。

回滚到空库：把最后的 `up` 换成 `down`。

## 6. 常见操作

```powershell
docker compose logs -f mysql     # 跟日志
docker compose stop              # 停，数据保留
docker compose start             # 再开
docker compose down              # 删容器，数据卷保留
docker compose down -v           # ⚠️ 连数据卷一起删，整个库清空
```

**忘记密码 / 想换 `.env` 里的密码**：只能重置，数据会没：

```powershell
docker compose down -v
docker compose up -d
```

**备份 / 恢复**（数据在 Docker 命名卷里，不在工作区）：

```powershell
docker exec crystdo-mysql sh -c 'mysqldump -uroot -p"$MYSQL_ROOT_PASSWORD" --databases crystdo' > crystdo-backup.sql
Get-Content crystdo-backup.sql | docker exec -i crystdo-mysql sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD"'
```

## 7. 排错

| 现象 | 原因 / 处理 |
| --- | --- |
| `port is already allocated` | 3307 被占用，改 `compose.yaml` 左边的端口，同时改连接串 |
| `ERROR 1045 (28000)` | `.env` 密码和库里不一致（改完没重置），`down -v` 重来 |
| 容器一直 `unhealthy` | `docker compose logs mysql` 看原因；Windows 上多半是磁盘/内存紧张 |
| 中文乱码 | 连接串缺 `charset=utf8mb4`，或建库时不是 `utf8mb4_0900_ai_ci` |
| 时间差 8 小时 | 连接串缺 `loc=UTC`，或 `compose.yaml` 的 `--default-time-zone` 被改过 |
