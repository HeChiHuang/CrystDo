package httpapi

import (
	"context"
	"errors"
	"io"
	"net/http"
	"strings"
	"time"

	"crystdo/server/internal/recall"
)

func (d Deps) handleRecallSessionCreate(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Mode       string `json:"mode"`
		QuestionID string `json:"question_id"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	user := userFrom(r.Context())
	session, err := d.Recall.CreateSession(r.Context(), user.ID, req.Mode, req.QuestionID)
	if err != nil {
		d.writeRecallSessionError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"session": session})
}

func (d Deps) handleRecallSessionGet(w http.ResponseWriter, r *http.Request) {
	user := userFrom(r.Context())
	session, err := d.Recall.GetSession(r.Context(), user.ID, r.PathValue("id"))
	if err != nil {
		d.writeRecallSessionError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"session": session})
}

func (d Deps) handleRecallAsk(w http.ResponseWriter, r *http.Request) {
	user := userFrom(r.Context())
	stream, err := d.Recall.Ask(r.Context(), user.ID, r.PathValue("id"))
	if err != nil {
		d.writeRecallSessionError(w, r, err)
		return
	}
	d.streamRecall(w, r, stream)
}

func (d Deps) handleRecallAnswer(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Content string `json:"content"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	user := userFrom(r.Context())
	stream, err := d.Recall.Answer(r.Context(), user.ID, r.PathValue("id"), req.Content)
	if err != nil {
		d.writeRecallSessionError(w, r, err)
		return
	}
	d.streamRecall(w, r, stream)
}

func (d Deps) handleRecallMastery(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Mastery int `json:"mastery"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	user := userFrom(r.Context())
	session, err := d.Recall.SetMastery(r.Context(), user.ID, r.PathValue("id"), req.Mastery)
	if err != nil {
		d.writeRecallSessionError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"session": session})
}

func (d Deps) streamRecall(w http.ResponseWriter, r *http.Request, stream *recall.Stream) {
	flusher, ok := w.(http.Flusher)
	if !ok {
		writeError(w, http.StatusInternalServerError, "internal", "当前连接不支持流式输出", nil)
		return
	}

	w.Header().Set("Content-Type", "text/event-stream; charset=utf-8")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")
	w.Header().Set("X-Accel-Buffering", "no")
	w.WriteHeader(http.StatusOK)
	flusher.Flush()

	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Minute)
	defer cancel()

	var full strings.Builder
	for {
		chunk, err := stream.Next()
		if err != nil {
			if errors.Is(err, io.EOF) {
				break
			}
			writeSSE(w, flusher, "error", map[string]string{"code": "upstream_error", "message": err.Error()})
			_ = stream.Close()
			return
		}
		if chunk == "" {
			continue
		}
		full.WriteString(chunk)
		writeSSE(w, flusher, "delta", map[string]string{"text": chunk})
	}
	_ = stream.Close()

	if err := stream.Done(ctx, full.String()); err != nil {
		d.Logger.Error("recall persist failed", "err", err, "request_id", requestID(ctx))
		writeSSE(w, flusher, "error", map[string]string{"code": "persist_failed", "message": "回复已生成但保存失败"})
		return
	}
	writeSSE(w, flusher, "done", map[string]string{"text": full.String()})
}

func (d Deps) writeRecallSessionError(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, recall.ErrNotFound):
		writeError(w, http.StatusNotFound, "not_found", "题目或会话不存在", nil)
	case errors.Is(err, recall.ErrInvalid):
		writeError(w, http.StatusBadRequest, "invalid_argument", err.Error(), nil)
	default:
		d.writeRecallSessionError(w, r, err)
	}
}
