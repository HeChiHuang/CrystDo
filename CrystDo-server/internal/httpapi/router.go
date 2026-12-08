package httpapi

import (
	"log/slog"
	"net/http"

	"crystdo/server/internal/auth"
	"crystdo/server/internal/codetop"
	"crystdo/server/internal/interview"
	"crystdo/server/internal/library"
	"crystdo/server/internal/llm"
	"crystdo/server/internal/mastery"
	"crystdo/server/internal/metrics"
	"crystdo/server/internal/plan"
	"crystdo/server/internal/recall"
	"crystdo/server/internal/resume"
)

// Deps 是路由需要的依赖。Auth 为 nil 时只注册健康检查（测试用）。
type Deps struct {
	Logger    *slog.Logger
	Version   string
	Auth      *auth.Service
	LLM       *llm.Service
	Library   *library.Service
	Interview *interview.Service
	Plan      *plan.Service
	Resume    *resume.Service
	Recall    *recall.Service
	CodeTop   *codetop.Client
	Mastery   *mastery.Service
	Metrics   *metrics.Registry
}

// NewRouter 注册所有路由，并把中间件从外到内串起来。
//
// 未匹配的路径（包括方法不对的请求）统一走 "/" 兜底，返回 JSON 404，
// 这样客户端不用区分"路由不存在"和"方法不支持"两种 HTML 错误页。
func NewRouter(d Deps) http.Handler {
	mux := http.NewServeMux()

	if d.Metrics != nil {
		mux.Handle("GET /metrics", d.Metrics.Handler())
	}

	mux.HandleFunc("GET /api/v1/healthz", handleHealthz)
	mux.HandleFunc("GET /api/v1/version", handleVersion(d.Version))

	if d.LLM != nil {
		mux.HandleFunc("GET /api/v1/llm/providers", d.requireAuth(d.handleLLMList))
		mux.HandleFunc("POST /api/v1/llm/providers", d.requireAuth(d.handleLLMCreate))
		mux.HandleFunc("PUT /api/v1/llm/providers/{id}", d.requireAuth(d.handleLLMUpdate))
		mux.HandleFunc("DELETE /api/v1/llm/providers/{id}", d.requireAuth(d.handleLLMDelete))
		mux.HandleFunc("POST /api/v1/llm/providers/{id}/test", d.requireAuth(d.handleLLMTest))
		mux.HandleFunc("POST /api/v1/llm/chat", d.requireAuth(d.handleLLMChat))
		mux.HandleFunc("POST /api/v1/diagrams/generate", d.requireAuth(d.handleDiagramGenerate))
	}

	if d.Auth != nil {
		mux.HandleFunc("POST /api/v1/auth/login", d.handleLogin)
		mux.HandleFunc("POST /api/v1/auth/refresh", d.handleRefresh)
		mux.HandleFunc("POST /api/v1/auth/logout", d.handleLogout)
		mux.HandleFunc("POST /api/v1/auth/logout-all", d.requireAuth(d.handleLogoutAll))
		mux.HandleFunc("GET /api/v1/auth/me", d.requireAuth(d.handleMe))
		mux.HandleFunc("POST /api/v1/auth/password", d.requireAuth(d.handlePassword))
	}

	if d.Library != nil {
		mux.HandleFunc("GET /api/v1/library", d.requireAuth(d.handleLibraryGet))
		mux.HandleFunc("PUT /api/v1/library", d.requireAuth(d.handleLibraryPut))
		mux.HandleFunc("POST /api/v1/library/bootstrap", d.requireAuth(d.handleLibraryBootstrap))
	}

	if d.Interview != nil {
		mux.HandleFunc("POST /api/v1/interview/sessions", d.requireAuth(d.handleInterviewCreate))
		mux.HandleFunc("GET /api/v1/interview/sessions", d.requireAuth(d.handleInterviewList))
		mux.HandleFunc("GET /api/v1/interview/sessions/{id}", d.requireAuth(d.handleInterviewGet))
		mux.HandleFunc("POST /api/v1/interview/sessions/{id}/start", d.requireAuth(d.handleInterviewStart))
		mux.HandleFunc("POST /api/v1/interview/sessions/{id}/answer", d.requireAuth(d.handleInterviewAnswer))
		mux.HandleFunc("POST /api/v1/interview/sessions/{id}/help", d.requireAuth(d.handleInterviewHelp))
		mux.HandleFunc("POST /api/v1/interview/sessions/{id}/finish", d.requireAuth(d.handleInterviewFinish))
		mux.HandleFunc("PUT /api/v1/interview/sessions/{id}/report", d.requireAuth(d.handleInterviewUpdateReport))

		mux.HandleFunc("GET /api/v1/interview/styles", d.requireAuth(d.handleStylesList))
		mux.HandleFunc("POST /api/v1/interview/styles", d.requireAuth(d.handleStyleCreate))
		mux.HandleFunc("PUT /api/v1/interview/styles/{id}", d.requireAuth(d.handleStyleUpdate))
		mux.HandleFunc("DELETE /api/v1/interview/styles/{id}", d.requireAuth(d.handleStyleDelete))

		mux.HandleFunc("GET /api/v1/interview/resume-notes", d.requireAuth(d.handleResumeNotesList))
		mux.HandleFunc("POST /api/v1/interview/resume-notes", d.requireAuth(d.handleResumeNoteCreate))
		mux.HandleFunc("PUT /api/v1/interview/resume-notes/{id}", d.requireAuth(d.handleResumeNoteUpdate))
		mux.HandleFunc("DELETE /api/v1/interview/resume-notes/{id}", d.requireAuth(d.handleResumeNoteDelete))
	}

	if d.Resume != nil {
		mux.HandleFunc("GET /api/v1/resumes", d.requireAuth(d.handleResumeList))
		mux.HandleFunc("POST /api/v1/resumes", d.requireAuth(d.handleResumeCreate))
		mux.HandleFunc("GET /api/v1/resumes/{id}", d.requireAuth(d.handleResumeGet))
		mux.HandleFunc("PUT /api/v1/resumes/{id}", d.requireAuth(d.handleResumeUpdate))
		mux.HandleFunc("DELETE /api/v1/resumes/{id}", d.requireAuth(d.handleResumeDelete))
	}

	if d.Plan != nil {
		mux.HandleFunc("GET /api/v1/plan/items", d.requireAuth(d.handlePlanList))
		mux.HandleFunc("POST /api/v1/plan/items", d.requireAuth(d.handlePlanCreate))
		mux.HandleFunc("PUT /api/v1/plan/items/{id}", d.requireAuth(d.handlePlanUpdate))
		mux.HandleFunc("DELETE /api/v1/plan/items/{id}", d.requireAuth(d.handlePlanDelete))
	}

	if d.CodeTop != nil {
		mux.HandleFunc("GET /api/v1/codetop/search", d.requireAuth(d.handleCodeTopSearch))
	}

	if d.Mastery != nil {
		mux.HandleFunc("GET /api/v1/codetop/mastery", d.requireAuth(d.handleMasteryList))
		mux.HandleFunc("PUT /api/v1/codetop/mastery/{questionID}", d.requireAuth(d.handleMasteryPut))
		mux.HandleFunc("DELETE /api/v1/codetop/mastery/{questionID}", d.requireAuth(d.handleMasteryDelete))
	}

	if d.Recall != nil {
		mux.HandleFunc("GET /api/v1/recall/questions", d.requireAuth(d.handleRecallQuestions))
		mux.HandleFunc("GET /api/v1/recall/config", d.requireAuth(d.handleRecallConfigGet))
		mux.HandleFunc("PUT /api/v1/recall/config", d.requireAuth(d.handleRecallConfigPut))
		mux.HandleFunc("GET /api/v1/recall/notes/{id}", d.requireAuth(d.handleRecallNoteGet))
		mux.HandleFunc("PUT /api/v1/recall/notes/{id}", d.requireAuth(d.handleRecallNotePut))
		mux.HandleFunc("POST /api/v1/recall/sessions", d.requireAuth(d.handleRecallSessionCreate))
		mux.HandleFunc("GET /api/v1/recall/sessions/{id}", d.requireAuth(d.handleRecallSessionGet))
		mux.HandleFunc("POST /api/v1/recall/sessions/{id}/ask", d.requireAuth(d.handleRecallAsk))
		mux.HandleFunc("POST /api/v1/recall/sessions/{id}/answer", d.requireAuth(d.handleRecallAnswer))
		mux.HandleFunc("POST /api/v1/recall/sessions/{id}/mastery", d.requireAuth(d.handleRecallMastery))
	}

	mux.HandleFunc("/", handleNotFound)

	var h http.Handler = mux
	if d.Metrics != nil {
		h = d.Metrics.Middleware(h)
	}
	h = withCORS(h)
	h = withLogging(d.Logger, h)
	h = withRecover(d.Logger, h)
	h = withRequestID(h)
	return h
}
