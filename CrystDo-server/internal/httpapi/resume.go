package httpapi

import (
	"errors"
	"net/http"

	"crystdo/server/internal/resume"
)

func (d Deps) handleResumeList(w http.ResponseWriter, r *http.Request) {
	user := userFrom(r.Context())
	items, err := d.Resume.List(r.Context(), user.ID)
	if err != nil {
		d.writeResumeError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"resumes": items})
}

func (d Deps) handleResumeCreate(w http.ResponseWriter, r *http.Request) {
	var in resume.Input
	if !decodeJSON(w, r, &in) {
		return
	}
	user := userFrom(r.Context())
	item, err := d.Resume.Create(r.Context(), user.ID, &in)
	if err != nil {
		d.writeResumeError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"resume": item})
}

func (d Deps) handleResumeGet(w http.ResponseWriter, r *http.Request) {
	user := userFrom(r.Context())
	item, err := d.Resume.Get(r.Context(), user.ID, r.PathValue("id"))
	if err != nil {
		d.writeResumeError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, item)
}

func (d Deps) handleResumeUpdate(w http.ResponseWriter, r *http.Request) {
	var in resume.Input
	if !decodeJSON(w, r, &in) {
		return
	}
	user := userFrom(r.Context())
	item, err := d.Resume.Update(r.Context(), user.ID, r.PathValue("id"), &in)
	if err != nil {
		d.writeResumeError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"resume": item})
}

func (d Deps) handleResumeDelete(w http.ResponseWriter, r *http.Request) {
	user := userFrom(r.Context())
	if err := d.Resume.Delete(r.Context(), user.ID, r.PathValue("id")); err != nil {
		d.writeResumeError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (d Deps) writeResumeError(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, resume.ErrInvalid):
		writeError(w, http.StatusBadRequest, "invalid_argument", "简历数据不合法（需要 CanvasEditor 的 deltaSetLike 结构）", nil)
	case errors.Is(err, resume.ErrNotFound):
		writeError(w, http.StatusNotFound, "not_found", "简历不存在", nil)
	default:
		d.Logger.Error("resume failed", "err", err, "request_id", requestID(r.Context()))
		writeError(w, http.StatusInternalServerError, "internal", "服务器内部错误", nil)
	}
}
