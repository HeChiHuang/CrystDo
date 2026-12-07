package interview

import (
	"context"
	"fmt"
	"regexp"
	"strings"
	"time"

	"crystdo/server/internal/idgen"
	"crystdo/server/internal/llm"
)

var scorePattern = regexp.MustCompile(`得分[:：]\s*(\d{1,2})`)

type Store interface {
	CreateSession(ctx context.Context, s *Session) error
	GetSession(ctx context.Context, userID, id string) (*Session, error)
	ListSessions(ctx context.Context, userID string, limit int) ([]Session, error)
	FinishSession(ctx context.Context, id, report, reportData string) error
	UpdateReport(ctx context.Context, userID, id, report, reportData string) error
	AppendMessage(ctx context.Context, m *Message) error
	ListMessages(ctx context.Context, sessionID string) ([]Message, error)

	ListStyles(ctx context.Context, userID string) ([]Style, error)
	GetStyle(ctx context.Context, userID, id string) (*Style, error)
	CreateStyle(ctx context.Context, s *Style) error
	UpdateStyle(ctx context.Context, s *Style) error
	DeleteStyle(ctx context.Context, userID, id string) error

	ListResumeNotes(ctx context.Context, userID string) ([]ResumeNote, error)
	GetResumeNotes(ctx context.Context, userID string, ids []string) ([]ResumeNote, error)
	CreateResumeNote(ctx context.Context, n *ResumeNote) error
	UpdateResumeNote(ctx context.Context, n *ResumeNote) error
	DeleteResumeNote(ctx context.Context, userID, id string) error

	DocContents(ctx context.Context, userID string, docIDs []string) (map[string]string, error)
	DocTitles(ctx context.Context, userID string, docIDs []string) (map[string]string, error)
}

type Service struct {
	store Store
	llm   *llm.Service
	now   func() time.Time
}

func NewService(store Store, llmService *llm.Service) *Service {
	return &Service{store: store, llm: llmService, now: time.Now}
}

const (
	maxDocChars  = 4000
	maxCtxChars  = 12000
	maxNoteChars = 3000
	maxManual    = 4000
)

// Create 建一场面试：把选中的文档、简历、手填内容拼成上下文。
func (s *Service) Create(ctx context.Context, userID string, req *CreateRequest) (*Session, error) {
	style, err := s.store.GetStyle(ctx, userID, req.StyleID)
	if err != nil {
		return nil, err
	}

	count := req.QuestionCount
	if count == 0 {
		count = 8
	}
	if count < 3 || count > 20 {
		return nil, llm.ErrInvalid
	}

	context, title, err := s.buildContext(ctx, userID, req)
	if err != nil {
		return nil, err
	}
	if strings.TrimSpace(title) == "" {
		title = fmt.Sprintf("%s · %d 题", style.Name, count)
	}

	session := &Session{
		UserID:        userID,
		ID:            idgen.New("itv_"),
		Title:         title,
		Status:        "active",
		StyleID:       style.ID,
		StylePrompt:   style.Prompt,
		ProviderID:    req.ProviderID,
		QuestionCount: count,
		Difficulty:    normalizeDifficulty(req.Difficulty),
		Focus:         strings.Join(req.Focus, ","),
		Context:       context,
		DocIDs:        req.DocIDs,
		ResumeNoteIDs: req.ResumeNoteIDs,
	}
	if err := s.store.CreateSession(ctx, session); err != nil {
		return nil, err
	}
	return session, nil
}

func (s *Service) Get(ctx context.Context, userID, id string) (*SessionDetail, error) {
	session, err := s.store.GetSession(ctx, userID, id)
	if err != nil {
		return nil, err
	}
	messages, err := s.store.ListMessages(ctx, session.ID)
	if err != nil {
		return nil, err
	}
	return &SessionDetail{Session: *session, Messages: messages}, nil
}

func (s *Service) List(ctx context.Context, userID string, limit int) ([]Session, error) {
	if limit <= 0 || limit > 100 {
		limit = 30
	}
	return s.store.ListSessions(ctx, userID, limit)
}

// Start 生成第一题。
func (s *Service) Start(ctx context.Context, userID, id string) (*Stream, error) {
	session, messages, err := s.load(ctx, userID, id)
	if err != nil {
		return nil, err
	}
	if len(messages) > 0 {
		return nil, fmt.Errorf("%w: 这场面试已经开始", llm.ErrInvalid)
	}

	msgs := []llm.Message{
		{Role: "system", Content: s.systemPrompt(session, 1)},
		{Role: "user", Content: "现在开始面试，请出第一道题。一次只问一个问题，不要自我介绍。"},
	}
	return s.stream(ctx, userID, session.ProviderID, msgs, func(ctx context.Context, full string) error {
		return s.store.AppendMessage(ctx, &Message{
			ID:         idgen.New("msg_"),
			SessionID:  session.ID,
			Role:       "assistant",
			Kind:       "question",
			QuestionNo: 1,
			Content:    full,
		})
	})
}

// Answer 提交回答：先点评、给分，再问下一题。
func (s *Service) Answer(ctx context.Context, userID, id, content string) (*Stream, error) {
	content = strings.TrimSpace(content)
	if content == "" {
		return nil, llm.ErrInvalid
	}
	session, messages, err := s.load(ctx, userID, id)
	if err != nil {
		return nil, err
	}
	if session.Status == "finished" {
		return nil, fmt.Errorf("%w: 这场面试已经结束", llm.ErrInvalid)
	}

	questionNo := currentQuestion(messages)
	if err := s.store.AppendMessage(ctx, &Message{
		ID:         idgen.New("msg_"),
		SessionID:  session.ID,
		Role:       "user",
		Kind:       "answer",
		QuestionNo: questionNo,
		Content:    content,
	}); err != nil {
		return nil, err
	}

	msgs := []llm.Message{{Role: "system", Content: s.systemPrompt(session, questionNo)}}
	for _, m := range messages {
		msgs = append(msgs, llm.Message{Role: m.Role, Content: m.Content})
	}
	msgs = append(msgs, llm.Message{Role: "user", Content: content})

	return s.stream(ctx, userID, session.ProviderID, msgs, func(ctx context.Context, full string) error {
		score := parseScore(full)
		return s.store.AppendMessage(ctx, &Message{
			ID:         idgen.New("msg_"),
			SessionID:  session.ID,
			Role:       "assistant",
			Kind:       "feedback",
			QuestionNo: questionNo,
			Score:      score,
			Content:    full,
		})
	})
}

// Finish 生成复盘报告。
func (s *Service) Finish(ctx context.Context, userID, id string) (*Stream, error) {
	session, messages, err := s.load(ctx, userID, id)
	if err != nil {
		return nil, err
	}

	msgs := []llm.Message{{Role: "system", Content: s.systemPrompt(session, currentQuestion(messages))}}
	for _, m := range messages {
		msgs = append(msgs, llm.Message{Role: m.Role, Content: m.Content})
	}
	msgs = append(msgs, llm.Message{
		Role: "user",
		Content: "面试结束。请给出复盘报告，包含：1) 总分（100 分制）；2) 四个维度各 1-10 分：基础、深度、表达、取舍；" +
			"3) 三条做得好的；4) 三条最该补的；5) 建议复习的知识点清单。用 Markdown 列表，不要客套话。",
	})

	return s.stream(ctx, userID, session.ProviderID, msgs, func(ctx context.Context, full string) error {
		if err := s.store.AppendMessage(ctx, &Message{
			ID:         idgen.New("msg_"),
			SessionID:  session.ID,
			Role:       "assistant",
			Kind:       "report",
			QuestionNo: currentQuestion(messages),
			Content:    full,
		}); err != nil {
			return err
		}
		return s.store.FinishSession(ctx, session.ID, full, reportDataJSON(full))
	})
}

func (s *Service) load(ctx context.Context, userID, id string) (*Session, []Message, error) {
	session, err := s.store.GetSession(ctx, userID, id)
	if err != nil {
		return nil, nil, err
	}
	messages, err := s.store.ListMessages(ctx, session.ID)
	if err != nil {
		return nil, nil, err
	}
	return session, messages, nil
}

func (s *Service) stream(ctx context.Context, userID, providerID string, messages []llm.Message, done func(context.Context, string) error) (*Stream, error) {
	temperature := 0.7
	maxTokens := 1200
	stream, err := s.llm.StreamChat(ctx, userID, llm.ChatRequest{
		ProviderID:  providerID,
		Messages:    messages,
		Temperature: &temperature,
		MaxTokens:   &maxTokens,
	})
	if err != nil {
		return nil, err
	}
	return &Stream{
		Next:  stream.Next,
		Close: stream.Close,
		Done:  done,
	}, nil
}

func (s *Service) systemPrompt(session *Session, questionNo int) string {
	var b strings.Builder
	b.WriteString(session.StylePrompt)
	b.WriteString("\n\n【面试材料】\n")
	b.WriteString(session.Context)
	b.WriteString(fmt.Sprintf("\n\n【进度】第 %d 题，共 %d 题；难度：%s。", questionNo, session.QuestionCount, session.Difficulty))
	if session.Focus != "" {
		b.WriteString("侧重点：" + session.Focus + "。")
	}
	return b.String()
}

func currentQuestion(messages []Message) int {
	max := 0
	for _, m := range messages {
		if m.QuestionNo > max {
			max = m.QuestionNo
		}
	}
	if max == 0 {
		return 1
	}
	return max
}

func parseScore(text string) *int {
	match := scorePattern.FindStringSubmatch(text)
	if len(match) != 2 {
		return nil
	}
	value := 0
	for _, r := range match[1] {
		value = value*10 + int(r-'0')
	}
	if value < 0 || value > 10 {
		return nil
	}
	return &value
}

func normalizeDifficulty(value string) string {
	switch value {
	case "basic", "advanced", "hard":
		return value
	default:
		return "standard"
	}
}

func (s *Service) buildContext(ctx context.Context, userID string, req *CreateRequest) (string, string, error) {
	var parts []string
	title := strings.TrimSpace(req.Title)

	if len(req.DocIDs) > 0 {
		contents, err := s.store.DocContents(ctx, userID, req.DocIDs)
		if err != nil {
			return "", "", err
		}
		titles, err := s.store.DocTitles(ctx, userID, req.DocIDs)
		if err != nil {
			return "", "", err
		}
		if title == "" && len(req.DocIDs) > 0 {
			title = titles[req.DocIDs[0]]
		}
		for _, docID := range req.DocIDs {
			body, ok := contents[docID]
			if !ok {
				continue
			}
			parts = append(parts, fmt.Sprintf("### %s\n%s", titles[docID], truncate(body, maxDocChars)))
		}
	}

	if len(req.ResumeNoteIDs) > 0 {
		notes, err := s.store.GetResumeNotes(ctx, userID, req.ResumeNoteIDs)
		if err != nil {
			return "", "", err
		}
		for _, note := range notes {
			parts = append(parts, fmt.Sprintf("### 简历：%s\n%s", note.Title, truncate(note.Content, maxNoteChars)))
		}
	}

	if manual := strings.TrimSpace(req.Manual); manual != "" {
		parts = append(parts, "### 候选人补充说明\n"+truncate(manual, maxManual))
	}

	if len(parts) == 0 {
		return "", "", fmt.Errorf("%w: 至少选一篇文档、一条简历，或手填一段内容", llm.ErrInvalid)
	}
	return truncate(strings.Join(parts, "\n\n"), maxCtxChars), title, nil
}

func truncate(s string, max int) string {
	runes := []rune(s)
	if len(runes) <= max {
		return s
	}
	return string(runes[:max]) + "…"
}

/* ---------------- 风格 ---------------- */

func (s *Service) ListStyles(ctx context.Context, userID string) ([]Style, error) {
	return s.store.ListStyles(ctx, userID)
}

func (s *Service) CreateStyle(ctx context.Context, style *Style) error {
	return s.store.CreateStyle(ctx, style)
}

func (s *Service) UpdateStyle(ctx context.Context, style *Style) error {
	return s.store.UpdateStyle(ctx, style)
}

func (s *Service) DeleteStyle(ctx context.Context, userID, id string) error {
	return s.store.DeleteStyle(ctx, userID, id)
}

/* ---------------- 简历条目 ---------------- */

func (s *Service) ListResumeNotes(ctx context.Context, userID string) ([]ResumeNote, error) {
	return s.store.ListResumeNotes(ctx, userID)
}

func (s *Service) CreateResumeNote(ctx context.Context, userID string, note *ResumeNote) error {
	note.UserID = userID
	return s.store.CreateResumeNote(ctx, note)
}

func (s *Service) UpdateResumeNote(ctx context.Context, userID string, note *ResumeNote) error {
	note.UserID = userID
	return s.store.UpdateResumeNote(ctx, note)
}

func (s *Service) DeleteResumeNote(ctx context.Context, userID, id string) error {
	return s.store.DeleteResumeNote(ctx, userID, id)
}

// UpdateReport 编辑最终评审报告。
func (s *Service) UpdateReport(ctx context.Context, userID, id, report, reportData string) error {
	if strings.TrimSpace(report) == "" {
		return llm.ErrInvalid
	}
	if reportData == "" {
		reportData = "null"
	}
	return s.store.UpdateReport(ctx, userID, id, report, reportData)
}
