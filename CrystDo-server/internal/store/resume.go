package store

import (
	"context"
	"database/sql"
	"errors"

	"crystdo/server/internal/resume"
)

type ResumeRepo struct {
	db *sql.DB
}

func NewResumeRepo(db *sql.DB) *ResumeRepo { return &ResumeRepo{db: db} }

func (r *ResumeRepo) List(ctx context.Context, userID string) ([]resume.Summary, error) {
	rows, err := r.db.QueryContext(ctx,
		`SELECT id, title, updated_at FROM resumes WHERE user_id = ? ORDER BY updated_at DESC`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []resume.Summary{}
	for rows.Next() {
		var s resume.Summary
		if err := rows.Scan(&s.ID, &s.Title, &s.UpdatedAt); err != nil {
			return nil, err
		}
		out = append(out, s)
	}
	return out, rows.Err()
}

func (r *ResumeRepo) Get(ctx context.Context, userID, id string) (*resume.Resume, error) {
	row := r.db.QueryRowContext(ctx,
		`SELECT id, title, data, updated_at FROM resumes WHERE id = ? AND user_id = ?`, id, userID)
	var res resume.Resume
	if err := row.Scan(&res.ID, &res.Title, &res.Data, &res.UpdatedAt); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, resume.ErrNotFound
		}
		return nil, err
	}
	return &res, nil
}

func (r *ResumeRepo) Create(ctx context.Context, userID string, res *resume.Resume) error {
	_, err := r.db.ExecContext(ctx,
		`INSERT INTO resumes (id, user_id, title, data) VALUES (?, ?, ?, ?)`,
		res.ID, userID, res.Title, res.Data)
	return err
}

func (r *ResumeRepo) Update(ctx context.Context, userID string, res *resume.Resume) error {
	result, err := r.db.ExecContext(ctx,
		`UPDATE resumes SET title = ?, data = ? WHERE id = ? AND user_id = ?`,
		res.Title, res.Data, res.ID, userID)
	if err != nil {
		return err
	}
	if n, _ := result.RowsAffected(); n == 0 {
		return resume.ErrNotFound
	}
	return nil
}

func (r *ResumeRepo) Delete(ctx context.Context, userID, id string) error {
	result, err := r.db.ExecContext(ctx, `DELETE FROM resumes WHERE id = ? AND user_id = ?`, id, userID)
	if err != nil {
		return err
	}
	if n, _ := result.RowsAffected(); n == 0 {
		return resume.ErrNotFound
	}
	return nil
}
