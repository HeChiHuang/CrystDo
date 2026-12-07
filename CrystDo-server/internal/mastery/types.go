package mastery

import (
	"context"
	"errors"
	"time"
)

var (
	ErrNotFound = errors.New("mastery mark not found")
	ErrInvalid  = errors.New("invalid mastery mark")
)

// 掌握度四档。库里只存下面这四个值，界面文案由客户端翻译成中文。
const (
	StatusTodo     = "todo"     // 未开始
	StatusLearning = "learning" // 在学
	StatusMastered = "mastered" // 已掌握
	StatusReview   = "review"   // 待复习
)

func ValidStatus(s string) bool {
	switch s {
	case StatusTodo, StatusLearning, StatusMastered, StatusReview:
		return true
	}
	return false
}

// Mark 是「我对某道题掌握到什么程度」，不是题目的副本。
type Mark struct {
	ID         string    `json:"id"`
	QuestionID int       `json:"question_id"`
	No         string    `json:"leetcode_no"`
	Title      string    `json:"title"`
	Difficulty int       `json:"difficulty"`
	Mastery    string    `json:"mastery"`
	UpdatedAt  time.Time `json:"updated_at"`
}

// Input 是写入时的请求体；题号题名来自客户端选的搜索结果。
type Input struct {
	No         string `json:"leetcode_no"`
	Title      string `json:"title"`
	Difficulty int    `json:"difficulty"`
	Mastery    string `json:"mastery"`
}

type Store interface {
	List(ctx context.Context, userID string) ([]Mark, error)
	Upsert(ctx context.Context, userID string, m *Mark) error
	Get(ctx context.Context, userID string, questionID int) (*Mark, error)
	Delete(ctx context.Context, userID string, questionID int) error
}
