package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"crystdo/server/internal/interview"
)

// InterviewRepo 是面试模块的 MySQL 仓储。
type InterviewRepo struct {
	db *sql.DB
}

func NewInterviewRepo(db *sql.DB) *InterviewRepo { return &InterviewRepo{db: db} }

func (r *InterviewRepo) CreateSession(ctx context.Context, s *interview.Session) error {
	_, err := r.db.ExecContext(ctx,
		`INSERT INTO interview_sessions
		 (id, user_id, title, status, style_id, style_prompt, provider_id, question_count, difficulty, focus, context, doc_ids, resume_note_ids)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		s.ID, s.UserID, s.Title, s.Status, s.StyleID, s.StylePrompt, nullString(s.ProviderID), s.QuestionCount, s.Difficulty, s.Focus, s.Context, jsonArg(s.DocIDs), jsonArg(s.ResumeNoteIDs))
	return err
}

func (r *InterviewRepo) GetSession(ctx context.Context, userID, id string) (*interview.Session, error) {
	row := r.db.QueryRowContext(ctx,
		`SELECT id, title, status, style_id, style_prompt, COALESCE(provider_id, ''), question_count, difficulty, focus, context,
		        COALESCE(report, ''), created_at, finished_at, COALESCE(doc_ids, '[]'), COALESCE(resume_note_ids, '[]'), COALESCE(report_data, 'null')
		 FROM interview_sessions WHERE id = ? AND user_id = ?`, id, userID)
	return scanSession(row)
}

func (r *InterviewRepo) ListSessions(ctx context.Context, userID string, limit int) ([]interview.Session, error) {
	rows, err := r.db.QueryContext(ctx,
		`SELECT id, title, status, style_id, style_prompt, COALESCE(provider_id, ''), question_count, difficulty, focus, context,
		        COALESCE(report, ''), created_at, finished_at, COALESCE(doc_ids, '[]'), COALESCE(resume_note_ids, '[]'), COALESCE(report_data, 'null')
		 FROM interview_sessions WHERE user_id = ? ORDER BY created_at DESC LIMIT ?`, userID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []interview.Session
	for rows.Next() {
		s, err := scanSession(rows)
		if err != nil {
			return nil, err
		}
		s.StylePrompt = ""
		s.Context = ""
		out = append(out, *s)
	}
	return out, rows.Err()
}

func (r *InterviewRepo) FinishSession(ctx context.Context, id, report, reportData string) error {
	_, err := r.db.ExecContext(ctx,
		`UPDATE interview_sessions SET status = 'finished', report = ?, report_data = ?, finished_at = CURRENT_TIMESTAMP(3) WHERE id = ?`,
		report, reportData, id)
	return err
}

func (r *InterviewRepo) AppendMessage(ctx context.Context, m *interview.Message) error {
	_, err := r.db.ExecContext(ctx,
		`INSERT INTO interview_messages (id, session_id, role, kind, question_no, score, content) VALUES (?, ?, ?, ?, ?, ?, ?)`,
		m.ID, m.SessionID, m.Role, m.Kind, m.QuestionNo, m.Score, m.Content)
	return err
}

func (r *InterviewRepo) ListMessages(ctx context.Context, sessionID string) ([]interview.Message, error) {
	rows, err := r.db.QueryContext(ctx,
		`SELECT id, role, kind, question_no, score, content, created_at
		 FROM interview_messages WHERE session_id = ? ORDER BY created_at, id`, sessionID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []interview.Message{}
	for rows.Next() {
		var m interview.Message
		var score sql.NullInt64
		if err := rows.Scan(&m.ID, &m.Role, &m.Kind, &m.QuestionNo, &score, &m.Content, &m.CreatedAt); err != nil {
			return nil, err
		}
		if score.Valid {
			v := int(score.Int64)
			m.Score = &v
		}
		out = append(out, m)
	}
	return out, rows.Err()
}

func scanSession(row interface{ Scan(...any) error }) (*interview.Session, error) {
	var (
		s          interview.Session
		finishedAt sql.NullTime
		docIDs     string
		noteIDs    string
		reportData string
	)
	err := row.Scan(&s.ID, &s.Title, &s.Status, &s.StyleID, &s.StylePrompt, &s.ProviderID,
		&s.QuestionCount, &s.Difficulty, &s.Focus, &s.Context, &s.Report, &s.CreatedAt, &finishedAt, &docIDs, &noteIDs, &reportData)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, interview.ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	if finishedAt.Valid {
		t := finishedAt.Time
		s.FinishedAt = &t
	}
	_ = json.Unmarshal([]byte(docIDs), &s.DocIDs)
	_ = json.Unmarshal([]byte(noteIDs), &s.ResumeNoteIDs)
	_ = json.Unmarshal([]byte(reportData), &s.ReportData)
	return &s, nil
}

func (r *InterviewRepo) ListStyles(ctx context.Context, userID string) ([]interview.Style, error) {
	rows, err := r.db.QueryContext(ctx,
		`SELECT id, name, description, prompt, builtin FROM interview_styles
		 WHERE user_id IS NULL OR user_id = ? ORDER BY builtin DESC, created_at`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []interview.Style{}
	for rows.Next() {
		var s interview.Style
		var builtin int
		if err := rows.Scan(&s.ID, &s.Name, &s.Description, &s.Prompt, &builtin); err != nil {
			return nil, err
		}
		s.Builtin = builtin == 1
		out = append(out, s)
	}
	return out, rows.Err()
}

func (r *InterviewRepo) GetStyle(ctx context.Context, userID, id string) (*interview.Style, error) {
	row := r.db.QueryRowContext(ctx,
		`SELECT id, name, description, prompt, builtin FROM interview_styles
		 WHERE id = ? AND (user_id IS NULL OR user_id = ?)`, id, userID)
	var s interview.Style
	var builtin int
	if err := row.Scan(&s.ID, &s.Name, &s.Description, &s.Prompt, &builtin); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, interview.ErrNotFound
		}
		return nil, err
	}
	s.Builtin = builtin == 1
	return &s, nil
}

func (r *InterviewRepo) CreateStyle(ctx context.Context, s *interview.Style) error {
	_, err := r.db.ExecContext(ctx,
		`INSERT INTO interview_styles (id, user_id, name, description, prompt, builtin) VALUES (?, ?, ?, ?, ?, 0)`,
		s.ID, s.UserID, s.Name, s.Description, s.Prompt)
	return err
}

func (r *InterviewRepo) UpdateStyle(ctx context.Context, s *interview.Style) error {
	res, err := r.db.ExecContext(ctx,
		`UPDATE interview_styles SET name = ?, description = ?, prompt = ? WHERE id = ? AND user_id = ?`,
		s.Name, s.Description, s.Prompt, s.ID, s.UserID)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return interview.ErrNotFound
	}
	return nil
}

func (r *InterviewRepo) DeleteStyle(ctx context.Context, userID, id string) error {
	res, err := r.db.ExecContext(ctx, `DELETE FROM interview_styles WHERE id = ? AND user_id = ?`, id, userID)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return interview.ErrNotFound
	}
	return nil
}

func (r *InterviewRepo) ListResumeNotes(ctx context.Context, userID string) ([]interview.ResumeNote, error) {
	rows, err := r.db.QueryContext(ctx,
		`SELECT id, title, content, sort_order FROM resume_notes WHERE user_id = ? ORDER BY sort_order, created_at`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []interview.ResumeNote{}
	for rows.Next() {
		var n interview.ResumeNote
		if err := rows.Scan(&n.ID, &n.Title, &n.Content, &n.SortOrder); err != nil {
			return nil, err
		}
		out = append(out, n)
	}
	return out, rows.Err()
}

func (r *InterviewRepo) GetResumeNotes(ctx context.Context, userID string, ids []string) ([]interview.ResumeNote, error) {
	if len(ids) == 0 {
		return nil, nil
	}
	args := make([]any, 0, len(ids)+1)
	args = append(args, userID)
	for _, id := range ids {
		args = append(args, id)
	}
	query := fmt.Sprintf(
		`SELECT id, title, content, sort_order FROM resume_notes WHERE user_id = ? AND id IN (%s)`,
		placeholders(len(ids)))
	rows, err := r.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []interview.ResumeNote{}
	for rows.Next() {
		var n interview.ResumeNote
		if err := rows.Scan(&n.ID, &n.Title, &n.Content, &n.SortOrder); err != nil {
			return nil, err
		}
		out = append(out, n)
	}
	return out, rows.Err()
}

func (r *InterviewRepo) CreateResumeNote(ctx context.Context, n *interview.ResumeNote) error {
	_, err := r.db.ExecContext(ctx,
		`INSERT INTO resume_notes (id, user_id, title, content, sort_order) VALUES (?, ?, ?, ?, ?)`,
		n.ID, n.UserID, n.Title, n.Content, n.SortOrder)
	return err
}

func (r *InterviewRepo) UpdateResumeNote(ctx context.Context, n *interview.ResumeNote) error {
	res, err := r.db.ExecContext(ctx,
		`UPDATE resume_notes SET title = ?, content = ? WHERE id = ? AND user_id = ?`,
		n.Title, n.Content, n.ID, n.UserID)
	if err != nil {
		return err
	}
	if rows, _ := res.RowsAffected(); rows == 0 {
		return interview.ErrNotFound
	}
	return nil
}

func (r *InterviewRepo) DeleteResumeNote(ctx context.Context, userID, id string) error {
	res, err := r.db.ExecContext(ctx, `DELETE FROM resume_notes WHERE id = ? AND user_id = ?`, id, userID)
	if err != nil {
		return err
	}
	if rows, _ := res.RowsAffected(); rows == 0 {
		return interview.ErrNotFound
	}
	return nil
}

func (r *InterviewRepo) DocContents(ctx context.Context, userID string, docIDs []string) (map[string]string, error) {
	if len(docIDs) == 0 {
		return map[string]string{}, nil
	}
	args := make([]any, 0, len(docIDs)+1)
	args = append(args, userID)
	for _, id := range docIDs {
		args = append(args, id)
	}
	query := fmt.Sprintf(
		`SELECT dc.doc_id, dc.body FROM doc_contents dc
		 JOIN nodes n ON n.id = dc.doc_id
		 WHERE n.user_id = ? AND n.deleted_at IS NULL AND n.id IN (%s)`, placeholders(len(docIDs)))
	rows, err := r.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := map[string]string{}
	for rows.Next() {
		var id, body string
		if err := rows.Scan(&id, &body); err != nil {
			return nil, err
		}
		out[id] = body
	}
	return out, rows.Err()
}

func (r *InterviewRepo) DocTitles(ctx context.Context, userID string, docIDs []string) (map[string]string, error) {
	if len(docIDs) == 0 {
		return map[string]string{}, nil
	}
	args := make([]any, 0, len(docIDs)+1)
	args = append(args, userID)
	for _, id := range docIDs {
		args = append(args, id)
	}
	query := fmt.Sprintf(
		`SELECT id, title FROM nodes WHERE user_id = ? AND deleted_at IS NULL AND id IN (%s)`,
		placeholders(len(docIDs)))
	rows, err := r.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := map[string]string{}
	for rows.Next() {
		var id, title string
		if err := rows.Scan(&id, &title); err != nil {
			return nil, err
		}
		out[id] = title
	}
	return out, rows.Err()
}

func nullString(v string) any {
	if strings.TrimSpace(v) == "" {
		return nil
	}
	return v
}

func jsonArg(ids []string) any {
	if ids == nil {
		return nil
	}
	data, err := json.Marshal(ids)
	if err != nil {
		return nil
	}
	return string(data)
}

func (r *InterviewRepo) UpdateReport(ctx context.Context, userID, id, report, reportData string) error {
	result, err := r.db.ExecContext(ctx, "UPDATE interview_sessions SET report = ?, report_data = ? WHERE id = ? AND user_id = ?", report, reportData, id, userID)
	if err != nil {
		return err
	}
	if n, _ := result.RowsAffected(); n == 0 {
		return interview.ErrNotFound
	}
	return nil
}
