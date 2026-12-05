package httpapi

import (
	"encoding/json"
	"log/slog"
	"net/http"
)

// 错误响应统一成 {"error":{"code","message","details"}}，
// 客户端只依赖 code，message 给人看。
type apiError struct {
	Error errorBody `json:"error"`
}

type errorBody struct {
	Code    string         `json:"code"`
	Message string         `json:"message"`
	Details map[string]any `json:"details,omitempty"`
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(v); err != nil {
		slog.Default().Error("encode response", "err", err)
	}
}

func writeError(w http.ResponseWriter, status int, code, message string, details map[string]any) {
	writeJSON(w, status, apiError{Error: errorBody{Code: code, Message: message, Details: details}})
}
