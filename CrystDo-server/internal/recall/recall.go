package recall

import (
	"context"
	"embed"
	"encoding/json"
	"errors"
	"time"

	"crystdo/server/internal/llm"
)

var ErrNotFound = errors.New("recall not found")

//go:embed syllabus.json
var syllabusFS embed.FS

type SeedQuestion struct {
	ID      string `json:"id"`
	Code    string `json:"code"`
	Module  string `json:"module"`
	Section string `json:"section"`
	Points  string `json:"points"`
	Level   string `json:"level"`
	Guide   string `json:"guide"`
	Core    bool   `json:"core"`
}

type NoteSummary struct {
	Mastery   int       `json:"mastery"`
	UpdatedAt time.Time `json:"updated_at"`
}

type Question struct {
	ID        string       `json:"id"`
	Code      string       `json:"code"`
	Module    string       `json:"module"`
	Section   string       `json:"section"`
	Points    string       `json:"points"`
	Level     string       `json:"level"`
	Source    string       `json:"source"`
	GuidePath string       `json:"guide_path"`
	Core      bool         `json:"core"`
	Note      *NoteSummary `json:"note,omitempty"`
}

type Config struct {
	Depth    int      `json:"depth"`
	Modules  []string `json:"modules"`
	NotesDir string   `json:"notes_dir"`
}

type Note struct {
	ID            string    `json:"id"`
	QuestionID    string    `json:"question_id"`
	OriginalText  string    `json:"original_text"`
	Corrections   string    `json:"corrections"`
	OralShort     string    `json:"oral_short"`
	OralLong      string    `json:"oral_long"`
	Followups     string    `json:"followups"`
	Mastery       int       `json:"mastery"`
	MasteryReason string    `json:"mastery_reason"`
	UpdatedAt     time.Time `json:"updated_at"`
}

type Store interface {
	CountQuestions(ctx context.Context) (int, error)
	SeedQuestions(ctx context.Context, rows []SeedQuestion) error
	ListQuestions(ctx context.Context, userID string) ([]Question, error)
	GetConfig(ctx context.Context, userID string) (*Config, error)
	SaveConfig(ctx context.Context, userID string, cfg *Config) error
	GetNote(ctx context.Context, userID, questionID string) (*Note, error)
	SaveNote(ctx context.Context, userID string, note *Note) error

	CreateSession(ctx context.Context, userID string, session *Session) error
	GetSession(ctx context.Context, userID, id string) (*Session, error)
	ListMessages(ctx context.Context, sessionID string) ([]Message, error)
	AppendMessage(ctx context.Context, message *Message, sessionID string) error
	UpdateCurrentQuestion(ctx context.Context, sessionID, questionID string) error
	GetReview(ctx context.Context, userID, questionID string) (*Review, error)
	UpsertReview(ctx context.Context, userID, questionID string, due time.Time, stage int) error
	DueReview(ctx context.Context, userID string) (*Review, error)
}

type Service struct {
	store Store
	llm   *llm.Service
}

func NewService(store Store, llmService *llm.Service) *Service {
	return &Service{store: store, llm: llmService}
}

func (s *Service) Seed(ctx context.Context) error {
	count, err := s.store.CountQuestions(ctx)
	if err != nil {
		return err
	}
	if count > 0 {
		return nil
	}
	raw, err := syllabusFS.ReadFile("syllabus.json")
	if err != nil {
		return err
	}
	var rows []SeedQuestion
	if err := json.Unmarshal(raw, &rows); err != nil {
		return err
	}
	return s.store.SeedQuestions(ctx, rows)
}

func (s *Service) List(ctx context.Context, userID string, modules []string) ([]Question, error) {
	all, err := s.store.ListQuestions(ctx, userID)
	if err != nil {
		return nil, err
	}
	cfg, err := s.config(ctx, userID)
	if err != nil {
		return nil, err
	}
	selected := modules
	if len(selected) == 0 {
		selected = cfg.Modules
	}
	allowed := map[string]bool{}
	for _, module := range selected {
		allowed[module] = true
	}
	out := make([]Question, 0, len(all))
	for _, q := range all {
		if len(selected) > 0 && !allowed[q.Module] {
			continue
		}
		out = append(out, q)
	}
	return out, nil
}

func (s *Service) config(ctx context.Context, userID string) (*Config, error) {
	cfg, err := s.store.GetConfig(ctx, userID)
	if err == ErrNotFound || (err == nil && cfg == nil) {
		return &Config{Depth: 2}, nil
	}
	return cfg, err
}

func (s *Service) GetConfig(ctx context.Context, userID string) (*Config, error) {
	return s.config(ctx, userID)
}

func (s *Service) SaveConfig(ctx context.Context, userID string, cfg *Config) (*Config, error) {
	if cfg.Depth < 1 || cfg.Depth > 3 {
		cfg.Depth = 2
	}
	if err := s.store.SaveConfig(ctx, userID, cfg); err != nil {
		return nil, err
	}
	return cfg, nil
}

func (s *Service) GetNote(ctx context.Context, userID, questionID string) (*Note, error) {
	return s.store.GetNote(ctx, userID, questionID)
}

func (s *Service) SaveNote(ctx context.Context, userID, questionID string, note *Note) (*Note, error) {
	note.QuestionID = questionID
	if note.Mastery < 0 || note.Mastery > 3 {
		note.Mastery = 0
	}
	if err := s.store.SaveNote(ctx, userID, note); err != nil {
		return nil, err
	}
	note.UpdatedAt = time.Now()
	return note, nil
}
