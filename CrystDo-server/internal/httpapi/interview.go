package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"

	"crystdo/server/internal/interview"
	"crystdo/server/internal/idgen"
	"crystdo/server/internal/llm"
)

func (d Deps) handleInterviewCreate(w http.ResponseWriter, r *http.Request) {
	var req interview.CreateRequest
	if !decodeJSON(w, r, &req) {
		return
	}
	user := userFrom(r.Context())
	session, err := d.Interview.Create(r.Context(), user.ID, &req)
	if err != nil {
		d.writeInterviewError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"session": session})
}

func (d Deps) handleInterviewList(w http.ResponseWriter, r *http.Request) {
	user := userFrom(r.Context())
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	sessions, err := d.Interview.List(r.Context(), user.ID, limit)
	if err != nil {
		d.writeInterviewError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"sessions": sessions})
}

func (d Deps) handleInterviewGet(w http.ResponseWriter, r *http.Request) {
	user := userFrom(r.Context())
	detail, err := d.Interview.Get(r.Context(), user.ID, r.PathValue("id"))
	if err != nil {
		d.writeInterviewError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, detail)
}

func (d Deps) handleInterviewStart(w http.ResponseWriter, r *http.Request) {
	user := userFrom(r.Context())
	stream, err := d.Interview.Start(r.Context(), user.ID, r.PathValue("id"))
	if err != nil {
		d.writeInterviewError(w, r, err)
		return
	}
	d.streamInterview(w, r, stream)
}

func (d Deps) handleInterviewAnswer(w http.ResponseWriter, r *http.Request) {
	var req interview.AnswerRequest
	if !decodeJSON(w, r, &req) {
		return
	}
	user := userFrom(r.Context())
	stream, err := d.Interview.Answer(r.Context(), user.ID, r.PathValue("id"), req.Content)
	if err != nil {
		d.writeInterviewError(w, r, err)
		return
	}
	d.streamInterview(w, r, stream)
}

func (d Deps) handleInterviewHelp(w http.ResponseWriter, r *http.Request) {
	user := userFrom(r.Context())
	stream, err := d.Interview.Help(r.Context(), user.ID, r.PathValue("id"))
	if err != nil {
		d.writeInterviewError(w, r, err)
		return
	}
	d.streamInterview(w, r, stream)
}

func (d Deps) handleInterviewFinish(w http.ResponseWriter, r *http.Request) {
	user := userFrom(r.Context())
	stream, err := d.Interview.Finish(r.Context(), user.ID, r.PathValue("id"))
	if err != nil {
		d.writeInterviewError(w, r, err)
		return
	}
	d.streamInterview(w, r, stream)
}

func (d Deps) handleStylesList(w http.ResponseWriter, r *http.Request) {
	user := userFrom(r.Context())
	styles, err := d.Interview.ListStyles(r.Context(), user.ID)
	if err != nil {
		d.writeInterviewError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"styles": styles})
}

func (d Deps) handleStyleCreate(w http.ResponseWriter, r *http.Request) {
	var in interview.StyleInput
	if !decodeJSON(w, r, &in) {
		return
	}
	if strings.TrimSpace(in.Name) == "" || strings.TrimSpace(in.Prompt) == "" {
		writeError(w, http.StatusBadRequest, "invalid_argument", "名称和提示词都不能为空", nil)
		return
	}
	user := userFrom(r.Context())
	style := &interview.Style{UserID: user.ID, ID: idgen.New("style_"), Name: in.Name, Description: in.Description, Prompt: in.Prompt}
	if err := d.Interview.CreateStyle(r.Context(), style); err != nil {
		d.writeInterviewError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"style": style})
}

func (d Deps) handleStyleUpdate(w http.ResponseWriter, r *http.Request) {
	var in interview.StyleInput
	if !decodeJSON(w, r, &in) {
		return
	}
	user := userFrom(r.Context())
	style := &interview.Style{UserID: user.ID, ID: r.PathValue("id"), Name: in.Name, Description: in.Description, Prompt: in.Prompt}
	if err := d.Interview.UpdateStyle(r.Context(), style); err != nil {
		d.writeInterviewError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"style": style})
}

func (d Deps) handleStyleDelete(w http.ResponseWriter, r *http.Request) {
	user := userFrom(r.Context())
	if err := d.Interview.DeleteStyle(r.Context(), user.ID, r.PathValue("id")); err != nil {
		d.writeInterviewError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (d Deps) handleResumeNotesList(w http.ResponseWriter, r *http.Request) {
	user := userFrom(r.Context())
	notes, err := d.Interview.ListResumeNotes(r.Context(), user.ID)
	if err != nil {
		d.writeInterviewError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"notes": notes})
}

func (d Deps) handleResumeNoteCreate(w http.ResponseWriter, r *http.Request) {
	var in interview.ResumeNoteInput
	if !decodeJSON(w, r, &in) {
		return
	}
	if strings.TrimSpace(in.Title) == "" || strings.TrimSpace(in.Content) == "" {
		writeError(w, http.StatusBadRequest, "invalid_argument", "标题和内容都不能为空", nil)
		return
	}
	user := userFrom(r.Context())
	note := &interview.ResumeNote{ID: idgen.New("res_"), Title: in.Title, Content: in.Content}
	if err := d.Interview.CreateResumeNote(r.Context(), user.ID, note); err != nil {
		d.writeInterviewError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"note": note})
}

func (d Deps) handleResumeNoteUpdate(w http.ResponseWriter, r *http.Request) {
	var in interview.ResumeNoteInput
	if !decodeJSON(w, r, &in) {
		return
	}
	user := userFrom(r.Context())
	note := &interview.ResumeNote{ID: r.PathValue("id"), Title: in.Title, Content: in.Content}
	if err := d.Interview.UpdateResumeNote(r.Context(), user.ID, note); err != nil {
		d.writeInterviewError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"note": note})
}

func (d Deps) handleResumeNoteDelete(w http.ResponseWriter, r *http.Request) {
	user := userFrom(r.Context())
	if err := d.Interview.DeleteResumeNote(r.Context(), user.ID, r.PathValue("id")); err != nil {
		d.writeInterviewError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// streamInterview 把 interview.Stream 转成 SSE：delta* → done/error。
func (d Deps) streamInterview(w http.ResponseWriter, r *http.Request, stream *interview.Stream) {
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
		d.Logger.Error("interview persist failed", "err", err, "request_id", requestID(ctx))
		writeSSE(w, flusher, "error", map[string]string{"code": "persist_failed", "message": "回复已生成但保存失败"})
		return
	}
	writeSSE(w, flusher, "done", map[string]string{"content": full.String()})
}

func writeSSE(w http.ResponseWriter, flusher http.Flusher, event string, payload any) {
	data, err := json.Marshal(payload)
	if err != nil {
		return
	}
	_, _ = fmt.Fprintf(w, "event: %s\ndata: %s\n\n", event, data)
	flusher.Flush()
}

func (d Deps) writeInterviewError(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, interview.ErrNotFound):
		writeError(w, http.StatusNotFound, "not_found", "面试不存在", nil)
	case errors.Is(err, llm.ErrNoDefault):
		writeError(w, http.StatusBadRequest, "no_provider", "还没有配置模型，请先在设置里添加", nil)
	case errors.Is(err, llm.ErrInvalid):
		writeError(w, http.StatusBadRequest, "invalid_argument", err.Error(), nil)
	default:
		d.Logger.Error("interview failed", "err", err, "request_id", requestID(r.Context()))
		writeError(w, http.StatusInternalServerError, "internal", "服务器内部错误", nil)
	}
}

func (d Deps) handleInterviewUpdateReport(w http.ResponseWriter, r *http.Request) {
	var req interview.ReportRequest
	if !decodeJSON(w, r, &req) {
		return
	}
	user := userFrom(r.Context())
	if err := d.Interview.UpdateReport(r.Context(), user.ID, r.PathValue("id"), req.Report, req.ReportData); err != nil {
		d.writeInterviewError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}
