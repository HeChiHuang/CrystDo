package httpapi

import "net/http"

// withCORS 允许桌面端（file:// 页面，Origin 为 null）和开发期网页跨域调用。
// 鉴权用 Bearer 而不是 Cookie，所以允许 * 不会引入 CSRF 风险。
func withCORS(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if origin := r.Header.Get("Origin"); origin != "" {
			w.Header().Set("Access-Control-Allow-Origin", "*")
			w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
			w.Header().Set("Access-Control-Allow-Headers", "Authorization, Content-Type, If-Match, X-Request-Id")
			w.Header().Set("Access-Control-Expose-Headers", "ETag, X-Request-Id")
			w.Header().Set("Access-Control-Max-Age", "600")
			// file:// 页面访问 127.0.0.1 会触发 Private Network Access 预检
			if r.Header.Get("Access-Control-Request-Private-Network") == "true" {
				w.Header().Set("Access-Control-Allow-Private-Network", "true")
			}
		}
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}
