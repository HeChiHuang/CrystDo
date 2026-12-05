# 登录系统（JWT）

> 状态：已实现并跑通（2026-12-05）
> 表结构见 [02-database.md](02-database.md#36-refresh_tokens登录会话0002)

## 1. 目标与边界

- 单账号，未来可能多账号；现在不开注册入口，账号由命令行创建
- 客户端：桌面端（长期在线）、网页版（搁置）
- 只解决"是不是你"，不做角色权限

不做：注册接口、找回密码邮件、OAuth、2FA、验证码。

## 2. 为什么是 JWT，以及它的代价

JWT 的价值：**验签不查库**，服务端无状态。
代价：**签出去的 token 收不回来**，过期前无法单方面作废。

三种补法：

| 做法 | 撤销 | 每请求查库 | 评价 |
| --- | --- | --- | --- |
| 纯 JWT，长有效期 | ❌ | 否 | 退出登录形同虚设 |
| **JWT + 短有效期 + DB refresh**（采用） | ✅ 撤销 refresh 即踢下线 | 否 | access 15 分钟盲区 |
| JWT + `revoked_jti` 每请求比对 | ✅ | 是 | 不如直接用不透明 token |

所以：**短命 access token（15 分钟，JWT）+ 长命 refresh token（30 天，随机串，入库可撤销）**。

被踢下线后，对方手里的 access 最多还能用 15 分钟——这是选 JWT 的固有代价，接受它。

## 3. 令牌

### 3.1 access token

```
Header:  {"alg":"HS256","typ":"JWT"}
Payload: {"sub":"u_...","handle":"huangfu","iss":"crystdo","aud":["crystdo-api"],
          "iat":...,"nbf":...,"exp":...,"jti":"jti_..."}
签名:    HMAC-SHA256(header.payload, CRYSTDO_JWT_SECRET)
```

规则：

- 只接受 `HS256`，显式拒绝 `none` 等其他算法（防算法混淆）
- 校验 `exp` / `nbf` / `iat` / `iss` / `aud`，允许 60 秒时钟偏差
- payload 不加密，**不放任何敏感信息**

### 3.2 refresh token

- 32 字节加密随机数，`base64url` 约 43 字符
- 库里只存 `SHA-256`，明文只在登录/刷新响应里出现一次
- 30 天滑动，每次使用都**旋转**（旧行标记 `used_at`，发新行，沿用 `family_id`）
- **复用检测**：收到 `used_at` 非空的 token → 视为泄露 → 撤销整条 family，返回 401

### 3.3 密钥管理

| 变量 | 说明 |
| --- | --- |
| `CRYSTDO_JWT_SECRET` | 当前签名密钥，≥ 32 字节，启动时校验 |
| `CRYSTDO_JWT_SECRET_PREVIOUS` | 验签时也接受旧密钥，签发只用新的 |
| `CRYSTDO_ACCESS_TTL` | 默认 `15m` |
| `CRYSTDO_REFRESH_TTL` | 默认 `720h` |

轮换：当前值挪到 `PREVIOUS`，生成新值填 `CURRENT`，重启。旧 token 自然过期，
这是 JWT 唯一可靠的"立即全端下线"手段。

## 4. 流程

### 登录

```
POST /auth/login {handle, password}
  → 限流检查（账号 5 次 / IP 20 次，15 分钟窗口）
  → 查用户 → bcrypt 比对（用户不存在也跑一次 bcrypt，避免时序泄露）
  → 成功：签 access（15m）+ 建 refresh（新 family）
  → 返回 {access_token, token_type, expires_in, refresh_token, user}
```

### 调用受保护接口

```
Authorization: Bearer <access>
  → 验签 + 标准声明 → 取 sub → 载入用户 → 处理
  → 失败 401 {code:"token_expired"}，客户端据此自动刷新
```

### 刷新

```
POST /auth/refresh {refresh_token}
  → 哈希查库 → 不存在/撤销/过期 → 401
  → used_at 非空 → 撤销 family → 401 token_reused
  → 正常：标记 used_at，写新行（同 family），返回新的一对
```

### 登出 / 改密

```
POST /auth/logout      {refresh_token}  撤销该行（access 最多再活 15 分钟）
POST /auth/logout-all  (Bearer)         撤销该用户所有 family
POST /auth/password    (Bearer)         校验旧密码 → 新哈希 → 撤销所有 refresh
```

### 账号管理（命令行，不走 HTTP）

```powershell
crystdo-api createuser --handle huangfu --password-stdin
crystdo-api passwd     --handle huangfu --password-stdin
```

## 5. 接口

| 方法 | 路径 | 鉴权 | 说明 |
| --- | --- | --- | --- |
| POST | `/api/v1/auth/login` | 无 | 返回 access + refresh |
| POST | `/api/v1/auth/refresh` | 无（凭 refresh） | 旋转 |
| POST | `/api/v1/auth/logout` | 无（凭 refresh） | 撤销当前设备 |
| POST | `/api/v1/auth/logout-all` | Bearer | 撤销全部设备 |
| GET | `/api/v1/auth/me` | Bearer | 当前用户 |
| POST | `/api/v1/auth/password` | Bearer | 改密码 |
| GET | `/api/v1/auth/sessions` | Bearer | M2：设备列表 |
| DELETE | `/api/v1/auth/sessions/{id}` | Bearer | M2：踢掉某设备 |

错误码：`invalid_credentials`、`too_many_attempts`、`token_expired`、
`token_reused`、`unauthorized`、`user_disabled`、`invalid_argument`。

## 6. 安全措施

| 项 | 做法 |
| --- | --- |
| 密码存储 | bcrypt cost 12；8～72 字节；超 72 直接拒绝（bcrypt 会截断） |
| 登录限流 | 账号 5 次 / IP 20 次，15 分钟窗口，内存计数（单实例） |
| 传输 | 公网必须 HTTPS；Go 只监听 `127.0.0.1`，由 Caddy 反代 |
| 日志 | 记 handle / ip / ua / request_id；**不记密码和 token** |
| 响应头 | 登录和刷新响应带 `Cache-Control: no-store` |
| token 位置 | 只允许 `Authorization` 头，禁止 query 参数 |

## 7. 客户端实现要点

### Electron

- access token **只放内存**，不落盘
- refresh token 落盘（建议 `safeStorage`，Windows 下是 DPAPI）
- 启动：拿 refresh 换 access；401 + `token_expired` 自动刷新一次再重放原请求
- 并发 401 时只允许一个刷新在飞（single-flight），其余等待结果

### 网页版（搁置）

- 现在：`localStorage` 存 refresh（XSS 风险自担，正文是 Markdown、React 默认转义）
- 恢复开发时改成 `HttpOnly` cookie + `SameSite=Lax` + CSRF token

## 8. 实现记录

### 代码位置

| 文件 | 内容 |
| --- | --- |
| `internal/auth/password.go` | bcrypt、长度校验、时序对齐 |
| `internal/auth/jwt.go` | HS256 签发/校验、拒绝 alg=none、旧密钥过渡 |
| `internal/auth/token.go` | refresh 生成与 SHA-256 |
| `internal/auth/limiter.go` | 进程内固定窗口计数 |
| `internal/auth/service.go` | 登录、刷新、复用检测、登出、改密、鉴权 |
| `internal/store/users.go` / `sessions.go` | 仓储 |
| `internal/httpapi/auth.go` / `middleware_auth.go` | 6 个接口 + Bearer 中间件 |
| `cmd/api/main.go` | `serve` / `createuser` / `passwd` 子命令 |
| `internal/auth/auth_test.go` | 11 个单测 |

### 实测结果

| 场景 | 结果 |
| --- | --- |
| 错密码 | 401 `invalid_credentials` |
| 连错 5 次后再试 | 429 `too_many_attempts`（正确密码也拒绝，15 分钟窗口） |
| 正确登录 | 200，access 344 字符 / refresh 43 字符 / `expires_in=900` |
| `GET /auth/me` | 200，中文显示名 UTF-8 正确 |
| 无 token / 伪造 token | 401 |
| 刷新 | 200，refresh 已旋转 |
| 重放旧 refresh | 401 `token_reused`，整条 family 撤销 |
| 登出后再刷新 | 401 |
| 改密码 | 204，其他设备全部失效，旧密码 401、新密码 200 |

单测 `go test ./...` 全过（约 5 秒，主要耗时在 bcrypt）。

### 已知限制

1. **锁定期间正确密码也拒绝**：按账号计失败次数的直接后果，15 分钟后恢复。
2. **没有会话列表 / 踢单个设备**：表结构已支持，接口留到 M2。
3. **没有过期清理任务**：`refresh_tokens` 会持续增长，M2 加定时清理。
4. **反向代理后 IP 会失真**：`clientIP` 目前只信任直连地址，上 Caddy 时要加受信任代理解析。
5. **网页版未实现**：token 存储方案等网页版恢复时再定。
