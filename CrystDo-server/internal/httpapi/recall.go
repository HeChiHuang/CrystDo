package httpapi

import (
	"errors"
	"net/http"
	"strings"

	"crystdo/server/internal/recall"
)

func (d Deps) handleRecallQuestions(w http.ResponseWriter, r *http.Request) {
	user := userFrom(r.Context())
	var modules []string
	if raw := r.URL.Query().Get("modules"); raw != "" {
		for _, item := range strings.Split(raw, ",") {
			if item = strings.TrimSpace(item); item != "" {
				modules = append(modules, item)
			}
		}
	}
	questions, err := d.Recall.List(r.Context(), user.ID, modules)
	if err != nil {
		d.writeRecallError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"questions": questions})
}

func (d Deps) handleRecallConfigGet(w http.ResponseWriter, r *http.Request) {
	user := userFrom(r.Context())
	cfg, err := d.Recall.GetConfig(r.Context(), user.ID)
	if err != nil {
		d.writeRecallError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, cfg)
}

func (d Deps) handleRecallConfigPut(w http.ResponseWriter, r *http.Request) {
	var cfg recall.Config
	if !decodeJSON(w, r, &cfg) {
		return
	}
	user := userFrom(r.Context())
	saved, err := d.Recall.SaveConfig(r.Context(), user.ID, &cfg)
	if err != nil {
		d.writeRecallError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, saved)
}

func (d Deps) handleRecallNoteGet(w http.ResponseWriter, r *http.Request) {
	user := userFrom(r.Context())
	note, err := d.Recall.GetNote(r.Context(), user.ID, r.PathValue("id"))
	if err != nil {
		if errors.Is(err, recall.ErrNotFound) {
			writeJSON(w, http.StatusOK, map[string]any{"note": nil})
			return
		}
		d.writeRecallError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"note": note})
}

func (d Deps) handleRecallNotePut(w http.ResponseWriter, r *http.Request) {
	var note recall.Note
	if !decodeJSON(w, r, &note) {
		return
	}
	user := userFrom(r.Context())
	saved, err := d.Recall.SaveNote(r.Context(), user.ID, r.PathValue("id"), &note)
	if err != nil {
		d.writeRecallError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"note": saved})
}

func (d Deps) writeRecallError(w http.ResponseWriter, r *http.Request, err error) {
	d.Logger.Error("recall failed", "err", err, "request_id", requestID(r.Context()))
	writeError(w, http.StatusInternalServerError, "internal", "服务器内部错误", nil)
}
