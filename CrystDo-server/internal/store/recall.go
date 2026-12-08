package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"time"

	"crystdo/server/internal/idgen"
	"crystdo/server/internal/recall"
)

type RecallRepo struct {
	db *sql.DB
}

func NewRecallRepo(db *sql.DB) *RecallRepo { return &RecallRepo{db: db} }

func (r *RecallRepo) CountQuestions(ctx context.Context) (int, error) {
	var count int
	err := r.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM recall_questions WHERE user_id IS NULL`).Scan(&count)
	return count, err
}

func (r *RecallRepo) SeedQuestions(ctx context.Context, rows []recall.SeedQuestion) error {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	stmt, err := tx.PrepareContext(ctx,
		`INSERT INTO recall_questions (id, user_id, code, module, section, points, level, source, guide_path, core)
		 VALUES (?, NULL, ?, ?, ?, ?, ?, 'general', ?, ?)
		 ON DUPLICATE KEY UPDATE module=VALUES(module), section=VALUES(section), points=VALUES(points),
		   level=VALUES(level), guide_path=VALUES(guide_path), core=VALUES(core)`)
	if err != nil {
		return err
	}
	defer stmt.Close()

	for _, row := range rows {
		core := 0
		if row.Core {
			core = 1
		}
		if _, err := stmt.ExecContext(ctx, row.ID, row.Code, row.Module, row.Section, row.Points, row.Level, row.Guide, core); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func (r *RecallRepo) ListQuestions(ctx context.Context, userID string) ([]recall.Question, error) {
	rows, err := r.db.QueryContext(ctx,
		`SELECT q.id, q.code, q.module, q.section, q.points, q.level, q.source, q.guide_path, q.core,
		        n.mastery, n.updated_at
		 FROM recall_questions q
		 LEFT JOIN recall_notes n ON n.question_id = q.id AND n.user_id = ?
		 WHERE q.user_id IS NULL OR q.user_id = ?
		 ORDER BY q.module, q.code`, userID, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []recall.Question{}
	for rows.Next() {
		var q recall.Question
		var core int
		var mastery sql.NullInt64
		var updated sql.NullTime
		if err := rows.Scan(&q.ID, &q.Code, &q.Module, &q.Section, &q.Points, &q.Level, &q.Source, &q.GuidePath, &core, &mastery, &updated); err != nil {
			return nil, err
		}
		q.Core = core == 1
		if mastery.Valid {
			q.Note = &recall.NoteSummary{Mastery: int(mastery.Int64), UpdatedAt: updated.Time}
		}
		out = append(out, q)
	}
	return out, rows.Err()
}

func (r *RecallRepo) GetConfig(ctx context.Context, userID string) (*recall.Config, error) {
	row := r.db.QueryRowContext(ctx, `SELECT depth, COALESCE(modules, '[]'), notes_dir FROM recall_config WHERE user_id = ?`, userID)
	var cfg recall.Config
	var modules []byte
	if err := row.Scan(&cfg.Depth, &modules, &cfg.NotesDir); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, recall.ErrNotFound
		}
		return nil, err
	}
	_ = json.Unmarshal(modules, &cfg.Modules)
	return &cfg, nil
}

func (r *RecallRepo) SaveConfig(ctx context.Context, userID string, cfg *recall.Config) error {
	modules, err := json.Marshal(cfg.Modules)
	if err != nil {
		return err
	}
	_, err = r.db.ExecContext(ctx,
		`INSERT INTO recall_config (user_id, depth, modules, notes_dir) VALUES (?, ?, ?, ?)
		 ON DUPLICATE KEY UPDATE depth=VALUES(depth), modules=VALUES(modules), notes_dir=VALUES(notes_dir)`,
		userID, cfg.Depth, string(modules), cfg.NotesDir)
	return err
}

func (r *RecallRepo) GetNote(ctx context.Context, userID, questionID string) (*recall.Note, error) {
	row := r.db.QueryRowContext(ctx,
		`SELECT id, question_id, original_text, COALESCE(corrections, '[]'), oral_short, oral_long,
		        COALESCE(followups, '[]'), mastery, mastery_reason, updated_at
		 FROM recall_notes WHERE user_id = ? AND question_id = ?`, userID, questionID)
	var note recall.Note
	var corrections, followups []byte
	if err := row.Scan(&note.ID, &note.QuestionID, &note.OriginalText, &corrections, &note.OralShort,
		&note.OralLong, &followups, &note.Mastery, &note.MasteryReason, &note.UpdatedAt); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, recall.ErrNotFound
		}
		return nil, err
	}
	note.Corrections = string(corrections)
	note.Followups = string(followups)
	return &note, nil
}

func (r *RecallRepo) SaveNote(ctx context.Context, userID string, note *recall.Note) error {
	if note.ID == "" {
		note.ID = idgen.New("rn_")
	}
	if note.Corrections == "" {
		note.Corrections = "[]"
	}
	if note.Followups == "" {
		note.Followups = "[]"
	}
	_, err := r.db.ExecContext(ctx,
		`INSERT INTO recall_notes (id, user_id, question_id, original_text, corrections, oral_short, oral_long, followups, mastery, mastery_reason)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		 ON DUPLICATE KEY UPDATE original_text=VALUES(original_text), corrections=VALUES(corrections),
		   oral_short=VALUES(oral_short), oral_long=VALUES(oral_long), followups=VALUES(followups),
		   mastery=VALUES(mastery), mastery_reason=VALUES(mastery_reason), updated_at=CURRENT_TIMESTAMP(3)`,
		note.ID, userID, note.QuestionID, note.OriginalText, note.Corrections, note.OralShort,
		note.OralLong, note.Followups, note.Mastery, note.MasteryReason)
	if err != nil {
		return err
	}
	note.UpdatedAt = time.Now()
	return nil
}

func (r *RecallRepo) CreateSession(ctx context.Context, userID string, s *recall.Session) error {
	_, err := r.db.ExecContext(ctx,
		`INSERT INTO recall_sessions (id, user_id, mode, status, current_question_id, depth) VALUES (?, ?, ?, ?, ?, ?)`,
		s.ID, userID, s.Mode, s.Status, s.CurrentQuestionID, s.Depth)
	return err
}

func (r *RecallRepo) GetSession(ctx context.Context, userID, id string) (*recall.Session, error) {
	row := r.db.QueryRowContext(ctx,
		`SELECT id, mode, status, COALESCE(current_question_id, ''), depth, started_at, finished_at
		 FROM recall_sessions WHERE id = ? AND user_id = ?`, id, userID)
	var s recall.Session
	var finished sql.NullTime
	if err := row.Scan(&s.ID, &s.Mode, &s.Status, &s.CurrentQuestionID, &s.Depth, &s.StartedAt, &finished); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, recall.ErrNotFound
		}
		return nil, err
	}
	if finished.Valid {
		t := finished.Time
		s.FinishedAt = &t
	}
	return &s, nil
}

func (r *RecallRepo) ListMessages(ctx context.Context, sessionID string) ([]recall.Message, error) {
	rows, err := r.db.QueryContext(ctx,
		`SELECT id, role, kind, content, created_at FROM recall_messages WHERE session_id = ? ORDER BY created_at`, sessionID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []recall.Message{}
	for rows.Next() {
		var m recall.Message
		if err := rows.Scan(&m.ID, &m.Role, &m.Kind, &m.Content, &m.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, m)
	}
	return out, rows.Err()
}

func (r *RecallRepo) AppendMessage(ctx context.Context, m *recall.Message, sessionID string) error {
	_, err := r.db.ExecContext(ctx,
		`INSERT INTO recall_messages (id, session_id, role, kind, content) VALUES (?, ?, ?, ?, ?)`,
		m.ID, sessionID, m.Role, m.Kind, m.Content)
	return err
}

func (r *RecallRepo) UpdateCurrentQuestion(ctx context.Context, sessionID, questionID string) error {
	_, err := r.db.ExecContext(ctx, `UPDATE recall_sessions SET current_question_id = ? WHERE id = ?`, questionID, sessionID)
	return err
}

func (r *RecallRepo) GetReview(ctx context.Context, userID, questionID string) (*recall.Review, error) {
	row := r.db.QueryRowContext(ctx,
		`SELECT question_id, due_at, stage FROM recall_reviews WHERE user_id = ? AND question_id = ?`, userID, questionID)
	var review recall.Review
	if err := row.Scan(&review.QuestionID, &review.DueAt, &review.Stage); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, recall.ErrNotFound
		}
		return nil, err
	}
	return &review, nil
}

func (r *RecallRepo) UpsertReview(ctx context.Context, userID, questionID string, due time.Time, stage int) error {
	_, err := r.db.ExecContext(ctx,
		`INSERT INTO recall_reviews (id, user_id, question_id, due_at, stage, interval_days)
		 VALUES (?, ?, ?, ?, ?, 1)
		 ON DUPLICATE KEY UPDATE due_at = VALUES(due_at), stage = VALUES(stage)`,
		idgen.New("rr_"), userID, questionID, due, stage)
	return err
}

func (r *RecallRepo) DueReview(ctx context.Context, userID string) (*recall.Review, error) {
	row := r.db.QueryRowContext(ctx,
		`SELECT question_id, due_at, stage FROM recall_reviews
		 WHERE user_id = ? AND due_at <= NOW(3)
		 ORDER BY due_at LIMIT 1`, userID)
	var review recall.Review
	if err := row.Scan(&review.QuestionID, &review.DueAt, &review.Stage); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, recall.ErrNotFound
		}
		return nil, err
	}
	return &review, nil
}