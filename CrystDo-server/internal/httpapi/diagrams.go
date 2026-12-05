package httpapi

import (
	"encoding/json"
	"net/http"
)

type diagramGenerateRequest struct {
	Title        string          `json:"title"`
	Content      string          `json:"content"`
	Feedback     string          `json:"feedback"`
	PreviousSpec json.RawMessage `json:"previous_spec"`
}

// handleDiagramGenerate 把文档交给模型生成 archify candidate JSON。
// prompt 在服务端（internal/llm/generate.go），客户端只负责传文档和反馈。
func (d Deps) handleDiagramGenerate(w http.ResponseWriter, r *http.Request) {
	var req diagramGenerateRequest
	if !decodeJSON(w, r, &req) {
		return
	}
	user := userFrom(r.Context())

	spec, err := d.LLM.GenerateDiagram(r.Context(), user.ID, req.Title, req.Content, req.Feedback, req.PreviousSpec)
	if err != nil {
		d.writeLLMError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"spec": spec})
}
