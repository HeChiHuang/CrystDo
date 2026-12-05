package store

import (
	"context"
	"database/sql"
	"errors"
	"crystdo/server/internal/llm"
)

// LLMRepo 实现 llm.ProviderStore。
type LLMRepo struct {
	db *sql.DB
}

func NewLLMRepo(db *sql.DB) *LLMRepo { return &LLMRepo{db: db} }

const llmColumns = `id, user_id, name, base_url, model, api_key_enc, key_hint, is_default, created_at, updated_at`

func scanProvider(row scanner) (*llm.Provider, error) {
	var (
		p         llm.Provider
		isDefault int
	)
	err := row.Scan(&p.ID, &p.UserID, &p.Name, &p.BaseURL, &p.Model, &p.APIKeyEnc, &p.KeyHint, &isDefault, &p.CreatedAt, &p.UpdatedAt)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, llm.ErrNotFound
		}
		return nil, err
	}
	p.IsDefault = isDefault == 1
	return &p, nil
}

func (r *LLMRepo) List(ctx context.Context, userID string) ([]llm.Provider, error) {
	rows, err := r.db.QueryContext(ctx,
		`SELECT `+llmColumns+` FROM llm_providers WHERE user_id = ? ORDER BY is_default DESC, created_at ASC`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []llm.Provider
	for rows.Next() {
		p, err := scanProvider(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *p)
	}
	return out, rows.Err()
}

func (r *LLMRepo) Get(ctx context.Context, userID, id string) (*llm.Provider, error) {
	row := r.db.QueryRowContext(ctx, `SELECT `+llmColumns+` FROM llm_providers WHERE id = ? AND user_id = ?`, id, userID)
	return scanProvider(row)
}

func (r *LLMRepo) GetDefault(ctx context.Context, userID string) (*llm.Provider, error) {
	row := r.db.QueryRowContext(ctx,
		`SELECT `+llmColumns+` FROM llm_providers WHERE user_id = ? AND is_default = 1 LIMIT 1`, userID)
	return scanProvider(row)
}

func (r *LLMRepo) Create(ctx context.Context, p *llm.Provider) error {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	var count int
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM llm_providers WHERE user_id = ?`, p.UserID).Scan(&count); err != nil {
		return err
	}
	if count == 0 {
		p.IsDefault = true // 第一个 provider 自动设为默认
	}
	if p.IsDefault {
		if _, err := tx.ExecContext(ctx, `UPDATE llm_providers SET is_default = 0 WHERE user_id = ?`, p.UserID); err != nil {
			return err
		}
	}

	_, err = tx.ExecContext(ctx,
		`INSERT INTO llm_providers (id, user_id, name, base_url, model, api_key_enc, key_hint, is_default, created_at, updated_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		p.ID, p.UserID, p.Name, p.BaseURL, p.Model, p.APIKeyEnc, p.KeyHint, boolInt(p.IsDefault), p.CreatedAt.UTC(), p.UpdatedAt.UTC(),
	)
	if err != nil {
		return err
	}
	return tx.Commit()
}

func (r *LLMRepo) Update(ctx context.Context, p *llm.Provider) error {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	if p.IsDefault {
		if _, err := tx.ExecContext(ctx, `UPDATE llm_providers SET is_default = 0 WHERE user_id = ?`, p.UserID); err != nil {
			return err
		}
	}

	res, err := tx.ExecContext(ctx,
		`UPDATE llm_providers SET name = ?, base_url = ?, model = ?, api_key_enc = ?, key_hint = ?, is_default = ?, updated_at = ?
		 WHERE id = ? AND user_id = ?`,
		p.Name, p.BaseURL, p.Model, p.APIKeyEnc, p.KeyHint, boolInt(p.IsDefault), p.UpdatedAt.UTC(), p.ID, p.UserID,
	)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return llm.ErrNotFound
	}
	return tx.Commit()
}

func (r *LLMRepo) Delete(ctx context.Context, userID, id string) error {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	var wasDefault int
	if err := tx.QueryRowContext(ctx, `SELECT is_default FROM llm_providers WHERE id = ? AND user_id = ?`, id, userID).Scan(&wasDefault); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return llm.ErrNotFound
		}
		return err
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM llm_providers WHERE id = ? AND user_id = ?`, id, userID); err != nil {
		return err
	}

	// 删掉的是默认项就顺位提一个，避免"没有任何默认 provider"
	if wasDefault == 1 {
		var nextID string
		err := tx.QueryRowContext(ctx, `SELECT id FROM llm_providers WHERE user_id = ? ORDER BY created_at ASC LIMIT 1`, userID).Scan(&nextID)
		if err == nil {
			if _, err := tx.ExecContext(ctx, `UPDATE llm_providers SET is_default = 1 WHERE id = ?`, nextID); err != nil {
				return err
			}
		} else if !errors.Is(err, sql.ErrNoRows) {
			return err
		}
	}
	return tx.Commit()
}

func boolInt(v bool) int {
	if v {
		return 1
	}
	return 0
}

