package plan

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"crystdo/server/internal/idgen"
)

var ErrInvalid = errors.New("invalid plan item")

type Service struct {
	store Store
	now   func() time.Time
}

func NewService(store Store) *Service {
	return &Service{store: store, now: time.Now}
}

func (s *Service) List(ctx context.Context, userID, date string) ([]Item, error) {
	date = strings.TrimSpace(date)
	if date == "" {
		date = s.now().Format("2006-01-02")
	}
	if _, err := time.Parse("2006-01-02", date); err != nil {
		return nil, fmt.Errorf("%w: 日期格式必须是 YYYY-MM-DD", ErrInvalid)
	}
	return s.store.List(ctx, userID, date)
}

func (s *Service) Create(ctx context.Context, userID string, in *Input) (*Item, error) {
	title := strings.TrimSpace(in.Title)
	if title == "" || len([]rune(title)) > 255 {
		return nil, fmt.Errorf("%w: 标题必须 1～255 字", ErrInvalid)
	}
	date := strings.TrimSpace(in.PlanDate)
	if date == "" {
		date = s.now().Format("2006-01-02")
	}
	if _, err := time.Parse("2006-01-02", date); err != nil {
		return nil, fmt.Errorf("%w: 日期格式必须是 YYYY-MM-DD", ErrInvalid)
	}
	if in.DurationMin != nil && (*in.DurationMin < 0 || *in.DurationMin > 600) {
		return nil, fmt.Errorf("%w: 预计时长必须在 0～600 分钟", ErrInvalid)
	}

	item := &Item{
		ID:          idgen.New("plan_"),
		PlanDate:    date,
		Title:       title,
		DocID:       in.DocID,
		DurationMin: in.DurationMin,
	}
	if err := s.store.Create(ctx, userID, item); err != nil {
		return nil, err
	}
	return item, nil
}

func (s *Service) Update(ctx context.Context, userID, id string, patch *Patch) (*Item, error) {
	item, err := s.store.Get(ctx, userID, id)
	if err != nil {
		return nil, err
	}
	if patch.Title != nil {
		title := strings.TrimSpace(*patch.Title)
		if title == "" || len([]rune(title)) > 255 {
			return nil, fmt.Errorf("%w: 标题必须 1～255 字", ErrInvalid)
		}
		item.Title = title
	}
	if patch.DocID != nil {
		if *patch.DocID == "" {
			item.DocID = nil
		} else {
			item.DocID = patch.DocID
		}
	}
	if patch.DurationMin != nil {
		if *patch.DurationMin <= 0 {
			item.DurationMin = nil
		} else if *patch.DurationMin > 600 {
			return nil, fmt.Errorf("%w: 预计时长必须在 0～600 分钟", ErrInvalid)
		} else {
			item.DurationMin = patch.DurationMin
		}
	}
	if patch.Done != nil {
		item.Done = *patch.Done
	}
	if patch.PlanDate != nil && *patch.PlanDate != "" {
		if _, err := time.Parse("2006-01-02", *patch.PlanDate); err != nil {
			return nil, fmt.Errorf("%w: 日期格式必须是 YYYY-MM-DD", ErrInvalid)
		}
		item.PlanDate = *patch.PlanDate
	}
	if err := s.store.Update(ctx, userID, item); err != nil {
		return nil, err
	}
	return item, nil
}

func (s *Service) Delete(ctx context.Context, userID, id string) error {
	return s.store.Delete(ctx, userID, id)
}
