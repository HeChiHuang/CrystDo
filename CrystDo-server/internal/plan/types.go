package plan

import (
	"context"
	"errors"
	"time"
)

var ErrNotFound = errors.New("plan item not found")

type Item struct {
	ID          string    `json:"id"`
	PlanDate    string    `json:"plan_date"`
	Title       string    `json:"title"`
	DocID       *string   `json:"doc_id"`
	DurationMin *int      `json:"duration_min"`
	Done        bool      `json:"done"`
	SortOrder   int       `json:"sort_order"`
	CreatedAt   time.Time `json:"created_at"`
}

type Input struct {
	PlanDate    string  `json:"plan_date"`
	Title       string  `json:"title"`
	DocID       *string `json:"doc_id"`
	DurationMin *int    `json:"duration_min"`
	Done        *bool   `json:"done"`
}

type Patch struct {
	Title       *string `json:"title"`
	DocID       *string `json:"doc_id"`
	DurationMin *int    `json:"duration_min"`
	Done        *bool   `json:"done"`
	PlanDate    *string `json:"plan_date"`
}

type Store interface {
	List(ctx context.Context, userID, date string) ([]Item, error)
	Create(ctx context.Context, userID string, item *Item) error
	Update(ctx context.Context, userID string, item *Item) error
	Get(ctx context.Context, userID, id string) (*Item, error)
	Delete(ctx context.Context, userID, id string) error
}
