package resume

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"time"

	"crystdo/server/internal/idgen"
)

var (
	ErrNotFound = errors.New("resume not found")
	ErrInvalid  = errors.New("invalid resume")
)

type Resume struct {
	ID        string    `json:"id"`
	Title     string    `json:"title"`
	Data      string    `json:"data"`
	UpdatedAt time.Time `json:"updated_at"`
}

type Summary struct {
	ID        string    `json:"id"`
	Title     string    `json:"title"`
	UpdatedAt time.Time `json:"updated_at"`
}

type Input struct {
	Title string `json:"title"`
	Data  string `json:"data"`
}

type Store interface {
	List(ctx context.Context, userID string) ([]Summary, error)
	Get(ctx context.Context, userID, id string) (*Resume, error)
	Create(ctx context.Context, userID string, r *Resume) error
	Update(ctx context.Context, userID string, r *Resume) error
	Delete(ctx context.Context, userID, id string) error
}

func newID() string { return idgen.New("res_") }

type Service struct {
	store Store
}

func NewService(store Store) *Service { return &Service{store: store} }

const maxDataBytes = 4 << 20 // 4 MB

func (s *Service) List(ctx context.Context, userID string) ([]Summary, error) {
	return s.store.List(ctx, userID)
}

func (s *Service) Get(ctx context.Context, userID, id string) (*Resume, error) {
	return s.store.Get(ctx, userID, id)
}

func (s *Service) Create(ctx context.Context, userID string, in *Input) (*Resume, error) {
	if err := validate(in); err != nil {
		return nil, err
	}
	title := strings.TrimSpace(in.Title)
	if title == "" {
		title = "未命名简历"
	}
	r := &Resume{ID: newID(), Title: title, Data: in.Data}
	if err := s.store.Create(ctx, userID, r); err != nil {
		return nil, err
	}
	return r, nil
}

func (s *Service) Update(ctx context.Context, userID, id string, in *Input) (*Resume, error) {
	if err := validate(in); err != nil {
		return nil, err
	}
	title := strings.TrimSpace(in.Title)
	if title == "" {
		title = "未命名简历"
	}
	r := &Resume{ID: id, Title: title, Data: in.Data}
	if err := s.store.Update(ctx, userID, r); err != nil {
		return nil, err
	}
	return r, nil
}

func (s *Service) Delete(ctx context.Context, userID, id string) error {
	return s.store.Delete(ctx, userID, id)
}

func validate(in *Input) error {
	if len(in.Data) == 0 || len(in.Data) > maxDataBytes {
		return ErrInvalid
	}
	var doc map[string]any
	if err := json.Unmarshal([]byte(in.Data), &doc); err != nil {
		return ErrInvalid
	}
	if _, ok := doc["deltaSetLike"]; !ok {
		return ErrInvalid
	}
	return nil
}
