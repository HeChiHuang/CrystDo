package httpapi

import (
	"errors"
	"net/http"

	"crystdo/server/internal/plan"
)

func (d Deps) handlePlanList(w http.ResponseWriter, r *http.Request) {
	user := userFrom(r.Context())
	items, err := d.Plan.List(r.Context(), user.ID, r.URL.Query().Get("date"))
	if err != nil {
		d.writePlanError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": items})
}

func (d Deps) handlePlanCreate(w http.ResponseWriter, r *http.Request) {
	var in plan.Input
	if !decodeJSON(w, r, &in) {
		return
	}
	user := userFrom(r.Context())
	item, err := d.Plan.Create(r.Context(), user.ID, &in)
	if err != nil {
		d.writePlanError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"item": item})
}

func (d Deps) handlePlanUpdate(w http.ResponseWriter, r *http.Request) {
	var patch plan.Patch
	if !decodeJSON(w, r, &patch) {
		return
	}
	user := userFrom(r.Context())
	item, err := d.Plan.Update(r.Context(), user.ID, r.PathValue("id"), &patch)
	if err != nil {
		d.writePlanError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"item": item})
}

func (d Deps) handlePlanDelete(w http.ResponseWriter, r *http.Request) {
	user := userFrom(r.Context())
	if err := d.Plan.Delete(r.Context(), user.ID, r.PathValue("id")); err != nil {
		d.writePlanError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (d Deps) writePlanError(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, plan.ErrInvalid):
		writeError(w, http.StatusBadRequest, "invalid_argument", err.Error(), nil)
	case errors.Is(err, plan.ErrNotFound):
		writeError(w, http.StatusNotFound, "not_found", "计划不存在", nil)
	default:
		d.Logger.Error("plan failed", "err", err, "request_id", requestID(r.Context()))
		writeError(w, http.StatusInternalServerError, "internal", "服务器内部错误", nil)
	}
}
