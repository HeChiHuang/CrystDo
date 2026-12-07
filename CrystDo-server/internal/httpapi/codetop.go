package httpapi

import (
	"errors"
	"net/http"
	"strconv"

	"crystdo/server/internal/codetop"
	"crystdo/server/internal/mastery"
)

/* ---------------- 题源（只读） ---------------- */

func (d Deps) handleCodeTopSearch(w http.ResponseWriter, r *http.Request) {
	questions, err := d.CodeTop.Search(r.Context(), r.URL.Query().Get("q"), 20)
	if err != nil {
		switch {
		case errors.Is(err, codetop.ErrInvalid):
			writeError(w, http.StatusBadRequest, "invalid_argument", err.Error(), nil)
		default:
			// 上游挂了是常态（限流、改字段），这里不把细节抛给用户，
			// 但日志要留全，否则下次坏了不知道坏在哪。
			d.Logger.Error("codetop search failed", "err", err, "request_id", requestID(r.Context()))
			writeError(w, http.StatusBadGateway, "codetop_unavailable", "题源暂时连不上，过一会儿再试", nil)
		}
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"questions": questions})
}

/* ---------------- 我的掌握度 ---------------- */

func (d Deps) handleMasteryList(w http.ResponseWriter, r *http.Request) {
	user := userFrom(r.Context())
	marks, err := d.Mastery.List(r.Context(), user.ID)
	if err != nil {
		d.writeMasteryError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"marks": marks})
}

func (d Deps) handleMasteryPut(w http.ResponseWriter, r *http.Request) {
	questionID, ok := parseQuestionID(w, r)
	if !ok {
		return
	}
	var in mastery.Input
	if !decodeJSON(w, r, &in) {
		return
	}
	user := userFrom(r.Context())
	mark, err := d.Mastery.Set(r.Context(), user.ID, questionID, &in)
	if err != nil {
		d.writeMasteryError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"mark": mark})
}

func (d Deps) handleMasteryDelete(w http.ResponseWriter, r *http.Request) {
	questionID, ok := parseQuestionID(w, r)
	if !ok {
		return
	}
	user := userFrom(r.Context())
	if err := d.Mastery.Delete(r.Context(), user.ID, questionID); err != nil {
		d.writeMasteryError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func parseQuestionID(w http.ResponseWriter, r *http.Request) (int, bool) {
	id, err := strconv.Atoi(r.PathValue("questionID"))
	if err != nil || id <= 0 {
		writeError(w, http.StatusBadRequest, "invalid_argument", "题号不合法", nil)
		return 0, false
	}
	return id, true
}

func (d Deps) writeMasteryError(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, mastery.ErrInvalid):
		writeError(w, http.StatusBadRequest, "invalid_argument", err.Error(), nil)
	case errors.Is(err, mastery.ErrNotFound):
		writeError(w, http.StatusNotFound, "not_found", "这道题还没标过", nil)
	default:
		d.Logger.Error("mastery failed", "err", err, "request_id", requestID(r.Context()))
		writeError(w, http.StatusInternalServerError, "internal", "服务器内部错误", nil)
	}
}
