package recall

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"crystdo/server/internal/idgen"
	"crystdo/server/internal/llm"
)

var ErrInvalid = errors.New("invalid recall request")

type Session struct {
	ID                string    `json:"id"`
	Mode              string    `json:"mode"`
	Status            string    `json:"status"`
	CurrentQuestionID string    `json:"current_question_id"`
	Depth             int       `json:"depth"`
	StartedAt         time.Time `json:"started_at"`
	FinishedAt        *time.Time `json:"finished_at"`
	Messages          []Message `json:"messages,omitempty"`
	Question          *Question `json:"question,omitempty"`
}

type Message struct {
	ID        string    `json:"id"`
	Role      string    `json:"role"`
	Kind      string    `json:"kind"`
	Content   string    `json:"content"`
	CreatedAt time.Time `json:"created_at"`
}

type Review struct {
	QuestionID string
	DueAt      time.Time
	Stage      int
}

type Stream struct {
	Next  func() (string, error)
	Close func() error
	Done  func(ctx context.Context, full string) error
}

type answerPayload struct {
	Corrections []struct {
		Original string `json:"original"`
		Problem  string `json:"problem"`
		Correct  string `json:"correct"`
		Source   string `json:"source"`
	} `json:"corrections"`
	Missing   []string `json:"missing"`
	OralShort string   `json:"oral_short"`
	OralLong  string   `json:"oral_long"`
	Followups []struct {
		Question string `json:"question"`
		Expected string `json:"expected"`
	} `json:"followups"`
}

const teachingRules = `你是一位 Java 后端辅导老师兼模拟面试官，执行「主动回忆法」。
规则：
1. 用户口述之前，绝不给答案或提示要点。
2. 用户的原话一字不改，你的纠错单独列出。
3. 纠错必须能溯源：文档里有依据的写「文档：<名字>」；没有依据只能标「推理，未验证」。
4. 不评分，不夸人，不说套话。
5. 口述版要顺着用户原来的思路整理，像用户自己能讲出口的话。`

func (s *Service) CreateSession(ctx context.Context, userID, mode, questionID string) (*Session, error) {
	if mode != "review" {
		mode = "teach"
	}
	cfg, err := s.config(ctx, userID)
	if err != nil {
		return nil, err
	}
	var question *Question
	if questionID != "" {
		question, err = s.questionByID(ctx, userID, questionID)
	} else {
		question, err = s.pickQuestion(ctx, userID, cfg, "")
	}
	if err != nil {
		return nil, err
	}
	session := &Session{
		ID:                idgen.New("rs_"),
		Mode:              mode,
		Status:            "active",
		CurrentQuestionID: question.ID,
		Depth:             cfg.Depth,
	}
	if err := s.store.CreateSession(ctx, userID, session); err != nil {
		return nil, err
	}
	session.Question = question
	return session, nil
}

func (s *Service) GetSession(ctx context.Context, userID, id string) (*Session, error) {
	session, err := s.store.GetSession(ctx, userID, id)
	if err != nil {
		return nil, err
	}
	messages, err := s.store.ListMessages(ctx, id)
	if err != nil {
		return nil, err
	}
	session.Messages = messages
	if question, _ := s.questionByID(ctx, userID, session.CurrentQuestionID); question != nil {
		session.Question = question
	}
	return session, nil
}

func (s *Service) Ask(ctx context.Context, userID, id string) (*Stream, error) {
	session, err := s.GetSession(ctx, userID, id)
	if err != nil {
		return nil, err
	}
	if session.Status == "finished" {
		return nil, fmt.Errorf("%w: 会话已结束", ErrInvalid)
	}
	if session.Question == nil {
		return nil, ErrNotFound
	}
	prompt := fmt.Sprintf("%s\n\n【题目】%s（%s）\n【考察点】%s\n【追问深度】%d/3\n\n请用面试官口吻出题：拆成 2~4 个小问，从通用知识落到具体场景；不要给答案；不要提你会考什么。末尾单独一行写「去哪查：%s」。",
		teachingRules, session.Question.Code, session.Question.Module, session.Question.Points, session.Depth, session.Question.GuidePath)

	msgs := []llm.Message{
		{Role: "system", Content: teachingRules},
		{Role: "user", Content: prompt},
	}
	return s.streamTurn(ctx, userID, msgs, func(ctx context.Context, full string) error {
		return s.store.AppendMessage(ctx, &Message{
			ID:      idgen.New("rm_"),
			Role:    "assistant",
			Kind:    "question",
			Content: full,
		}, id)
	})
}

func (s *Service) Answer(ctx context.Context, userID, id, content string) (*Stream, error) {
	content = strings.TrimSpace(content)
	if content == "" {
		return nil, fmt.Errorf("%w: 内容不能为空", ErrInvalid)
	}
	session, err := s.GetSession(ctx, userID, id)
	if err != nil {
		return nil, err
	}
	if session.Question == nil {
		return nil, ErrNotFound
	}
	// 原话先落库，模型只读
	if err := s.store.AppendMessage(ctx, &Message{
		ID:      idgen.New("rm_"),
		Role:    "user",
		Kind:    "original",
		Content: content,
	}, id); err != nil {
		return nil, err
	}

	prompt := fmt.Sprintf(`%s

【题目】%s（%s）
【考察点】%s
【追问深度】%d/3
【我的原话】
%s

请只输出一个 JSON（不要代码块、不要额外文字）：
{"corrections":[{"original":"原话片段","problem":"哪里错","correct":"正确说法","source":"文档：xxx 或 推理"}],"missing":["面试会问但漏掉的点"],"oral_short":"30 秒版","oral_long":"沿着原话思路整理的口述版，可分段","followups":[{"question":"追问","expected":"答到什么程度"}]}
追问数量按深度：浅=1，面试高频=2，深挖=3。`,
		teachingRules, session.Question.Code, session.Question.Module, session.Question.Points, session.Depth, content)

	msgs := []llm.Message{
		{Role: "system", Content: teachingRules + "\n只输出 JSON。"},
		{Role: "user", Content: prompt},
	}
	return s.streamTurn(ctx, userID, msgs, func(ctx context.Context, full string) error {
		payload, ok := parseAnswerPayload(full)
		note := &Note{QuestionID: session.Question.ID, OriginalText: content, Mastery: 0}
		if existing, err := s.store.GetNote(ctx, userID, session.Question.ID); err == nil && existing != nil {
			note = existing
			note.OriginalText = content
		}
		if ok {
			note.Corrections = mustJSON(payload.Corrections)
			note.OralShort = payload.OralShort
			note.OralLong = payload.OralLong
			note.Followups = mustJSON(payload.Followups)
		} else {
			note.Corrections = mustJSON(map[string]any{"raw": full, "parse_error": true})
		}
		if err := s.store.SaveNote(ctx, userID, note); err != nil {
			return err
		}
		return s.store.AppendMessage(ctx, &Message{
			ID:      idgen.New("rm_"),
			Role:    "assistant",
			Kind:    "correction",
			Content: full,
		}, id)
	})
}

func (s *Service) SetMastery(ctx context.Context, userID, id string, mastery int) (*Session, error) {
	session, err := s.GetSession(ctx, userID, id)
	if err != nil {
		return nil, err
	}
	if session.Question == nil {
		return nil, ErrNotFound
	}
	if mastery < 0 || mastery > 3 {
		return nil, fmt.Errorf("%w: 掌握度只能是 0-3", ErrInvalid)
	}
	note, err := s.store.GetNote(ctx, userID, session.Question.ID)
	if err != nil || note == nil {
		note = &Note{QuestionID: session.Question.ID}
	}
	note.Mastery = mastery
	if err := s.store.SaveNote(ctx, userID, note); err != nil {
		return nil, err
	}

	interval := 1
	stage := 1
	if mastery >= 2 {
		if review, err := s.store.GetReview(ctx, userID, session.Question.ID); err == nil && review != nil {
			stage = review.Stage + 1
		}
		intervals := []int{0, 1, 3, 7}
		if stage > 3 {
			stage = 3
		}
		interval = intervals[stage]
	}
	if err := s.store.UpsertReview(ctx, userID, session.Question.ID, time.Now().AddDate(0, 0, interval), stage); err != nil {
		return nil, err
	}

	next, err := s.pickQuestion(ctx, userID, &Config{Depth: session.Depth}, session.Question.ID)
	if err != nil {
		return nil, err
	}
	if err := s.store.UpdateCurrentQuestion(ctx, id, next.ID); err != nil {
		return nil, err
	}
	session.CurrentQuestionID = next.ID
	session.Question = next
	return session, nil
}

func (s *Service) pickQuestion(ctx context.Context, userID string, cfg *Config, exclude string) (*Question, error) {
	if cfg == nil {
		cfg = &Config{Depth: 2}
	}
	if due, err := s.store.DueReview(ctx, userID); err == nil && due != nil && due.QuestionID != exclude {
		if question, _ := s.questionByID(ctx, userID, due.QuestionID); question != nil {
			return question, nil
		}
	}
	questions, err := s.List(ctx, userID, nil)
	if err != nil {
		return nil, err
	}
	rank := map[string]int{"P0": 0, "P1": 1, "P2": 2}
	best := -1
	bestScore := 99
	for index, question := range questions {
		if question.ID == exclude {
			continue
		}
		if question.Note != nil && question.Note.Mastery >= 2 {
			continue
		}
		score := rank[question.Level]*10 + index%10
		if question.Note == nil {
			score--
		}
		if score < bestScore {
			bestScore = score
			best = index
		}
	}
	if best < 0 {
		return nil, ErrNotFound
	}
	return &questions[best], nil
}

func (s *Service) questionByID(ctx context.Context, userID, id string) (*Question, error) {
	questions, err := s.List(ctx, userID, nil)
	if err != nil {
		return nil, err
	}
	for index := range questions {
		if questions[index].ID == id {
			return &questions[index], nil
		}
	}
	return nil, ErrNotFound
}

func (s *Service) streamTurn(ctx context.Context, userID string, messages []llm.Message, done func(context.Context, string) error) (*Stream, error) {
	if s.llm == nil {
		return nil, fmt.Errorf("%w: 还没有配置模型", ErrInvalid)
	}
	temperature := 0.4
	maxTokens := 2000
	chat, err := s.llm.StreamChat(ctx, userID, llm.ChatRequest{
		Messages:    messages,
		Temperature: &temperature,
		MaxTokens:   &maxTokens,
	})
	if err != nil {
		return nil, err
	}
	return &Stream{Next: chat.Next, Close: chat.Close, Done: done}, nil
}

func parseAnswerPayload(raw string) (*answerPayload, bool) {
	text := strings.TrimSpace(raw)
	text = strings.TrimPrefix(text, "```json")
	text = strings.TrimPrefix(text, "```")
	text = strings.TrimSuffix(text, "```")
	start := strings.Index(text, "{")
	end := strings.LastIndex(text, "}")
	if start < 0 || end <= start {
		return nil, false
	}
	var payload answerPayload
	if err := json.Unmarshal([]byte(text[start:end+1]), &payload); err != nil {
		return nil, false
	}
	return &payload, true
}

func mustJSON(value any) string {
	data, err := json.Marshal(value)
	if err != nil {
		return "[]"
	}
	return string(data)
}
