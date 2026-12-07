package interview

import (
	"context"
	"errors"
	"time"
)

var ErrNotFound = errors.New("interview not found")

type Style struct {
	UserID      string `json:"-"`
	ID          string `json:"id"`
	Name        string `json:"name"`
	Description string `json:"description"`
	Prompt      string `json:"prompt"`
	Builtin     bool   `json:"builtin"`
}

type ResumeNote struct {
	UserID    string `json:"-"`
	ID        string `json:"id"`
	Title     string `json:"title"`
	Content   string `json:"content"`
	SortOrder int    `json:"sort_order"`
}

type Session struct {
	UserID        string     `json:"-"`
	ID            string     `json:"id"`
	Title         string     `json:"title"`
	Status        string     `json:"status"`
	StyleID       string     `json:"style_id"`
	StylePrompt   string     `json:"-"`
	ProviderID    string     `json:"provider_id"`
	QuestionCount int        `json:"question_count"`
	Difficulty    string     `json:"difficulty"`
	Focus         string     `json:"focus"`
	Context       string     `json:"-"`
	DocIDs        []string   `json:"doc_ids"`
	ResumeNoteIDs []string   `json:"resume_note_ids"`
	Report        string         `json:"report"`
	ReportData    map[string]any `json:"report_data"`
	CreatedAt     time.Time  `json:"created_at"`
	FinishedAt    *time.Time `json:"finished_at"`
}

type Message struct {
	SessionID  string    `json:"-"`
	ID         string    `json:"id"`
	Role       string    `json:"role"`
	Kind       string    `json:"kind"`
	QuestionNo int       `json:"question_no"`
	Score      *int      `json:"score"`
	Content    string    `json:"content"`
	CreatedAt  time.Time `json:"created_at"`
}

type SessionDetail struct {
	Session
	Messages []Message `json:"messages"`
}

type CreateRequest struct {
	Title         string   `json:"title"`
	StyleID       string   `json:"style_id"`
	ProviderID    string   `json:"provider_id"`
	QuestionCount int      `json:"question_count"`
	Difficulty    string   `json:"difficulty"`
	Focus         []string `json:"focus"`
	DocIDs        []string `json:"doc_ids"`
	ResumeNoteIDs []string `json:"resume_note_ids"`
	Manual        string   `json:"manual"`
}

type AnswerRequest struct {
	Content string `json:"content"`
}

type ReportRequest struct {
	Report     string `json:"report"`
	ReportData string `json:"report_data"`
}

type StyleInput struct {
	Name        string `json:"name"`
	Description string `json:"description"`
	Prompt      string `json:"prompt"`
}

type ResumeNoteInput struct {
	Title   string `json:"title"`
	Content string `json:"content"`
}

// Stream 是一段要转发成 SSE 的模型输出；Done 在流结束后落库。
type Stream struct {
	Next  func() (string, error)
	Done  func(ctx context.Context, full string) error
	Close func() error
}
