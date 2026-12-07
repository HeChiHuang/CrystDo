package httpapi

import (
	"errors"
	"net/http"

	"crystdo/server/internal/library"
)

// handleLibraryGet 返回整库快照（含版本号）。
func (d Deps) handleLibraryGet(w http.ResponseWriter, r *http.Request) {
	user := userFrom(r.Context())
	snapshot, err := d.Library.Get(r.Context(), user.ID)
	if err != nil {
		d.writeLibraryError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, snapshot)
}

// handleLibraryPut 整库覆盖；base_version 对不上返回 409。
func (d Deps) handleLibraryPut(w http.ResponseWriter, r *http.Request) {
	var req library.ReplaceRequest
	if !decodeJSON(w, r, &req) {
		return
	}
	user := userFrom(r.Context())
	version, err := d.Library.Replace(r.Context(), user.ID, &req)
	if err != nil {
		d.writeLibraryError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"library_version": version})
}

func (d Deps) writeLibraryError(w http.ResponseWriter, r *http.Request, err error) {
	var (
		validation *library.ValidationError
		conflict   *library.ConflictError
	)
	switch {
	case errors.As(err, &validation):
		writeError(w, http.StatusBadRequest, "invalid_argument", validation.Message, nil)
	case errors.As(err, &conflict):
		writeError(w, http.StatusConflict, "version_conflict", "服务端有更新的版本，请先拉取", map[string]any{
			"library_version": conflict.Current,
		})
	default:
		d.Logger.Error("library failed", "err", err, "request_id", requestID(r.Context()))
		writeError(w, http.StatusInternalServerError, "internal", "服务器内部错误", nil)
	}
}
