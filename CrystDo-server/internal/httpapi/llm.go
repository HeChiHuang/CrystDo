package httpapi

import (
	"errors"
	"net/http"
	"time"

	"crystdo/server/internal/llm"
)

type providerRequest struct {
	Name      string `json:"name"`
	BaseURL   string `json:"base_url"`
	Model     string `json:"model"`
	APIKey    string `json:"api_key"`
	IsDefault bool   `json:"is_default"`
}

type llmChatRequest struct {
	ProviderID  string        `json:"provider_id"`
	Messages    []llm.Message `json:"messages"`
	Temperature *float64      `json:"temperature"`
	MaxTokens   *int          `json:"max_tokens"`
	JSON        bool          `json:"json"`
}

func (d Deps) handleLLMList(w http.ResponseWriter, r *http.Request) {
	user := userFrom(r.Context())
	items, err := d.LLM.List(r.Context(), user.ID)
	if err != nil {
		d.writeLLMError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"providers": items})
}

func (d Deps) handleLLMCreate(w http.ResponseWriter, r *http.Request) {
	var req providerRequest
	if !decodeJSON(w, r, &req) {
		return
	}
	user := userFrom(r.Context())
	view, err := d.LLM.Create(r.Context(), user.ID, llm.ProviderInput{
		Name:      req.Name,
		BaseURL:   req.BaseURL,
		Model:     req.Model,
		APIKey:    req.APIKey,
		IsDefault: req.IsDefault,
	})
	if err != nil {
		d.writeLLMError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"provider": view})
}

func (d Deps) handleLLMUpdate(w http.ResponseWriter, r *http.Request) {
	var req providerRequest
	if !decodeJSON(w, r, &req) {
		return
	}
	user := userFrom(r.Context())
	view, err := d.LLM.Update(r.Context(), user.ID, r.PathValue("id"), llm.ProviderInput{
		Name:      req.Name,
		BaseURL:   req.BaseURL,
		Model:     req.Model,
		APIKey:    req.APIKey,
		IsDefault: req.IsDefault,
	})
	if err != nil {
		d.writeLLMError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"provider": view})
}

func (d Deps) handleLLMDelete(w http.ResponseWriter, r *http.Request) {
	user := userFrom(r.Context())
	if err := d.LLM.Delete(r.Context(), user.ID, r.PathValue("id")); err != nil {
		d.writeLLMError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (d Deps) handleLLMTest(w http.ResponseWriter, r *http.Request) {
	user := userFrom(r.Context())
	started := time.Now()
	res, err := d.LLM.Test(r.Context(), user.ID, r.PathValue("id"))
	if err != nil {
		d.writeLLMError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":         true,
		"model":      res.Model,
		"latency_ms": time.Since(started).Milliseconds(),
	})
}

func (d Deps) handleLLMChat(w http.ResponseWriter, r *http.Request) {
	var req llmChatRequest
	if !decodeJSON(w, r, &req) {
		return
	}
	user := userFrom(r.Context())
	res, err := d.LLM.Chat(r.Context(), user.ID, llm.ChatRequest{
		ProviderID:  req.ProviderID,
		Messages:    req.Messages,
		Temperature: req.Temperature,
		MaxTokens:   req.MaxTokens,
		JSONMode:    req.JSON,
	})
	if err != nil {
		d.writeLLMError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"content": res.Content,
		"model":   res.Model,
		"usage": map[string]int{
			"prompt_tokens":     res.PromptTokens,
			"completion_tokens": res.CompletionTokens,
		},
	})
}

// writeLLMError 把领域错误映射成固定错误码。
func (d Deps) writeLLMError(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, llm.ErrInvalid):
		writeError(w, http.StatusBadRequest, "invalid_argument", err.Error(), nil)
	case errors.Is(err, llm.ErrNotFound):
		writeError(w, http.StatusNotFound, "not_found", "provider 不存在", nil)
	case errors.Is(err, llm.ErrNoDefault):
		writeError(w, http.StatusBadRequest, "no_provider", "还没有配置模型，请先在设置里添加", nil)
	case errors.Is(err, llm.ErrUpstream):
		writeError(w, http.StatusBadGateway, "upstream_error", err.Error(), nil)
	default:
		d.Logger.Error("llm failed", "err", err, "request_id", requestID(r.Context()))
		writeError(w, http.StatusInternalServerError, "internal", "服务器内部错误", nil)
	}
}
