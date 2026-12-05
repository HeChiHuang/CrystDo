package httpapi

import (
	"context"
	"net/http"
	"strings"

	"crystdo/server/internal/auth"
)

type ctxKeyAuth int

const ctxKeyUser ctxKeyAuth = iota

func bearerToken(r *http.Request) (string, bool) {
	header := r.Header.Get("Authorization")
	const prefix = "Bearer "
	if len(header) <= len(prefix) || !strings.EqualFold(header[:len(prefix)], prefix) {
		return "", false
	}
	token := strings.TrimSpace(header[len(prefix):])
	return token, token != ""
}

// requireAuth 校验 access token，并把当前用户放进 context。
func (d Deps) requireAuth(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		raw, ok := bearerToken(r)
		if !ok {
			writeError(w, http.StatusUnauthorized, "unauthorized", "缺少 Authorization: Bearer <token>", nil)
			return
		}
		u, err := d.Auth.Authenticate(r.Context(), raw)
		if err != nil {
			d.writeAuthError(w, r, err)
			return
		}
		next(w, r.WithContext(context.WithValue(r.Context(), ctxKeyUser, u)))
	}
}

func userFrom(ctx context.Context) *auth.User {
	u, _ := ctx.Value(ctxKeyUser).(*auth.User)
	return u
}
