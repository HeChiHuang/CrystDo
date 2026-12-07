package store

import (
	"context"
	"database/sql"
	"errors"

	"crystdo/server/internal/mastery"
)

type MasteryRepo struct {
	db *sql.DB
}

func NewMasteryRepo(db *sql.DB) *MasteryRepo { return &MasteryRepo{db: db} }

const masteryColumns = `id, question_id, leetcode_no, title, difficulty, mastery, updated_at`

func scanMastery(row interface{ Scan(...any) error }) (*mastery.Mark, error) {
	var m mastery.Mark
	if err := row.Scan(&m.ID, &m.QuestionID, &m.No, &m.Title, &m.Difficulty, &m.Mastery, &m.UpdatedAt); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, mastery.ErrNotFound
		}
		return nil, err
	}
	return &m, nil
}

func (r *MasteryRepo) List(ctx context.Context, userID string) ([]mastery.Mark, error) {
	rows, err := r.db.QueryContext(ctx,
		`SELECT `+masteryColumns+` FROM question_mastery WHERE user_id = ? ORDER BY updated_at DESC`,
		userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []mastery.Mark{}
	for rows.Next() {
		m, err := scanMastery(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *m)
	}
	return out, rows.Err()
}

func (r *MasteryRepo) Get(ctx context.Context, userID string, questionID int) (*mastery.Mark, error) {
	row := r.db.QueryRowContext(ctx,
		`SELECT `+masteryColumns+` FROM question_mastery WHERE user_id = ? AND question_id = ?`,
		userID, questionID)
	return scanMastery(row)
}

func (r *MasteryRepo) Upsert(ctx context.Context, userID string, m *mastery.Mark) error {
	_, err := r.db.ExecContext(ctx,
		`INSERT INTO question_mastery (id, user_id, question_id, leetcode_no, title, difficulty, mastery)
		 VALUES (?, ?, ?, ?, ?, ?, ?)
		 ON DUPLICATE KEY UPDATE
		   leetcode_no = VALUES(leetcode_no),
		   title = VALUES(title),
		   difficulty = VALUES(difficulty),
		   mastery = VALUES(mastery),
		   updated_at = CURRENT_TIMESTAMP(3)`,
		m.ID, userID, m.QuestionID, m.No, m.Title, m.Difficulty, m.Mastery)
	return err
}

func (r *MasteryRepo) Delete(ctx context.Context, userID string, questionID int) error {
	res, err := r.db.ExecContext(ctx,
		`DELETE FROM question_mastery WHERE user_id = ? AND question_id = ?`, userID, questionID)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return mastery.ErrNotFound
	}
	return nil
}
