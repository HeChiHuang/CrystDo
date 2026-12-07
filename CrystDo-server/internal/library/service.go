package library

import "context"

// Store 是整库的仓储接口，由 internal/store 实现。
type Store interface {
	Load(ctx context.Context, userID string) (*Snapshot, error)
	Replace(ctx context.Context, userID string, flat *Flattened, baseVersion int64) (int64, error)
}

// Service 负责校验和编排；并发控制交给 Store 在事务里做。
type Service struct {
	store Store
}

func NewService(store Store) *Service {
	return &Service{store: store}
}

func (s *Service) Get(ctx context.Context, userID string) (*Snapshot, error) {
	return s.store.Load(ctx, userID)
}

func (s *Service) Replace(ctx context.Context, userID string, req *ReplaceRequest) (int64, error) {
	flat, err := ValidateAndFlatten(req)
	if err != nil {
		return 0, err
	}
	return s.store.Replace(ctx, userID, flat, req.BaseVersion)
}
