package mastery

import (
	"context"
	"fmt"
	"strings"

	"crystdo/server/internal/idgen"
)

type Service struct {
	store Store
}

func NewService(store Store) *Service {
	return &Service{store: store}
}

func (s *Service) List(ctx context.Context, userID string) ([]Mark, error) {
	return s.store.List(ctx, userID)
}

// Set 是幂等的：同一道题再标一次就覆盖，不产生第二行。
func (s *Service) Set(ctx context.Context, userID string, questionID int, in *Input) (*Mark, error) {
	if questionID <= 0 {
		return nil, fmt.Errorf("%w: 题号不合法", ErrInvalid)
	}
	title := strings.TrimSpace(in.Title)
	if title == "" || len([]rune(title)) > 255 {
		return nil, fmt.Errorf("%w: 题名必须 1～255 字", ErrInvalid)
	}
	no := strings.TrimSpace(in.No)
	if no == "" || len([]rune(no)) > 32 {
		return nil, fmt.Errorf("%w: 题号必须 1～32 字", ErrInvalid)
	}
	if in.Difficulty < 0 || in.Difficulty > 3 {
		return nil, fmt.Errorf("%w: 难度只能是 0～3", ErrInvalid)
	}
	status := strings.TrimSpace(in.Mastery)
	if status == "" {
		status = StatusTodo
	}
	if !ValidStatus(status) {
		return nil, fmt.Errorf("%w: 掌握度只能是 %s / %s / %s / %s",
			ErrInvalid, StatusTodo, StatusLearning, StatusMastered, StatusReview)
	}

	mark := &Mark{
		ID:         idgen.New("qm_"),
		QuestionID: questionID,
		No:         no,
		Title:      title,
		Difficulty: in.Difficulty,
		Mastery:    status,
	}
	if err := s.store.Upsert(ctx, userID, mark); err != nil {
		return nil, err
	}
	// 读回来是为了拿到 updated_at，也让「已有行」和「新建行」返回同一种形状。
	return s.store.Get(ctx, userID, questionID)
}

func (s *Service) Delete(ctx context.Context, userID string, questionID int) error {
	if questionID <= 0 {
		return fmt.Errorf("%w: 题号不合法", ErrInvalid)
	}
	return s.store.Delete(ctx, userID, questionID)
}
