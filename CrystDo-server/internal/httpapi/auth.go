package httpapi

import (
	"encoding/json"
	"errors"
	"net"
	"net/http"
	"strings"

	"crystdo/server/internal/auth"
)

type loginRequest struct {
	Handle   string `json:"handle"`
	Password string `json:"password"`
}

type refreshRequest struct {
	RefreshToken string `json:"refresh_token"`
}

type passwordRequest struct {
	OldPassword string `json:"old_password"`
	NewPassword string `json:"new_password"`
}

func decodeJSON(w http.ResponseWriter, r *http.Request, dst any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	if err := dec.Decode(dst); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_argument", "请求体不是合法 JSON", nil)
		return false
	}
	return true
}

// clientIP 先只信任直连地址；放到反向代理后面时再启用 X-Forwarded-For 解析。
func clientIP(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

func (d Deps) handleLogin(w http.ResponseWriter, r *http.Request) {
	var req loginRequest
	if !decodeJSON(w, r, &req) {
		return
	}
	if strings.TrimSpace(req.Handle) == "" || req.Password == "" {
		writeError(w, http.StatusBadRequest, "invalid_argument", "handle 和 password 必填", nil)
		return
	}

	res, err := d.Auth.Login(r.Context(), req.Handle, req.Password, r.UserAgent(), clientIP(r))
	if err != nil {
		d.writeAuthError(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusOK, res)
}

func (d Deps) handleRefresh(w http.ResponseWriter, r *http.Request) {
	var req refreshRequest
	if !decodeJSON(w, r, &req) {
		return
	}
	if req.RefreshToken == "" {
		writeError(w, http.StatusBadRequest, "invalid_argument", "refresh_token 必填", nil)
		return
	}

	res, err := d.Auth.Refresh(r.Context(), req.RefreshToken, r.UserAgent(), clientIP(r))
	if err != nil {
		d.writeAuthError(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusOK, res)
}

func (d Deps) handleLogout(w http.ResponseWriter, r *http.Request) {
	var req refreshRequest
	if !decodeJSON(w, r, &req) {
		return
	}
	if err := d.Auth.Logout(r.Context(), req.RefreshToken); err != nil {
		d.writeAuthError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (d Deps) handleLogoutAll(w http.ResponseWriter, r *http.Request) {
	u := userFrom(r.Context())
	if err := d.Auth.LogoutAll(r.Context(), u.ID); err != nil {
		d.writeAuthError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (d Deps) handleMe(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{"user": userFrom(r.Context())})
}

func (d Deps) handlePassword(w http.ResponseWriter, r *http.Request) {
	var req passwordRequest
	if !decodeJSON(w, r, &req) {
		return
	}
	u := userFrom(r.Context())
	if err := d.Auth.ChangePassword(r.Context(), u.ID, req.OldPassword, req.NewPassword); err != nil {
		d.writeAuthError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// writeAuthError 把领域错误映射成固定错误码，客户端只依赖 code。
func (d Deps) writeAuthError(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, auth.ErrInvalidCredentials):
		writeError(w, http.StatusUnauthorized, "invalid_credentials", "账号或密码不正确", nil)
	case errors.Is(err, auth.ErrTooManyAttempts):
		writeError(w, http.StatusTooManyRequests, "too_many_attempts", "尝试次数过多，请稍后再试", nil)
	case errors.Is(err, auth.ErrTokenExpired):
		writeError(w, http.StatusUnauthorized, "token_expired", "令牌已过期", nil)
	case errors.Is(err, auth.ErrTokenReused):
		writeError(w, http.StatusUnauthorized, "token_reused", "令牌已被使用过，请重新登录", nil)
	case errors.Is(err, auth.ErrInvalidToken), errors.Is(err, auth.ErrUnauthorized):
		writeError(w, http.StatusUnauthorized, "unauthorized", "未登录或令牌无效", nil)
	case errors.Is(err, auth.ErrUserDisabled):
		writeError(w, http.StatusForbidden, "user_disabled", "账号已停用", nil)
	case errors.Is(err, auth.ErrWeakPassword):
		writeError(w, http.StatusBadRequest, "invalid_argument", "密码长度必须是 8～72 字节", nil)
	default:
		d.Logger.Error("auth failed", "err", err, "request_id", requestID(r.Context()))
		writeError(w, http.StatusInternalServerError, "internal", "服务器内部错误", nil)
	}
}
