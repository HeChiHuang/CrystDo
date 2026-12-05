package httpapi

import (
	"log/slog"
	"net/http"

	"crystdo/server/internal/auth"
)

// Deps 是路由需要的依赖。Auth 为 nil 时只注册健康检查（测试用）。
type Deps struct {
	Logger  *slog.Logger
	Version string
	Auth    *auth.Service
}

// NewRouter 注册所有路由，并把中间件从外到内串起来。
//
// 未匹配的路径（包括方法不对的请求）统一走 "/" 兜底，返回 JSON 404，
// 这样客户端不用区分"路由不存在"和"方法不支持"两种 HTML 错误页。
func NewRouter(d Deps) http.Handler {
	mux := http.NewServeMux()

	mux.HandleFunc("GET /api/v1/healthz", handleHealthz)
	mux.HandleFunc("GET /api/v1/version", handleVersion(d.Version))

	if d.Auth != nil {
		mux.HandleFunc("POST /api/v1/auth/login", d.handleLogin)
		mux.HandleFunc("POST /api/v1/auth/refresh", d.handleRefresh)
		mux.HandleFunc("POST /api/v1/auth/logout", d.handleLogout)
		mux.HandleFunc("POST /api/v1/auth/logout-all", d.requireAuth(d.handleLogoutAll))
		mux.HandleFunc("GET /api/v1/auth/me", d.requireAuth(d.handleMe))
		mux.HandleFunc("POST /api/v1/auth/password", d.requireAuth(d.handlePassword))
	}

	mux.HandleFunc("/", handleNotFound)

	var h http.Handler = mux
	h = withLogging(d.Logger, h)
	h = withRecover(d.Logger, h)
	h = withRequestID(h)
	return h
}
