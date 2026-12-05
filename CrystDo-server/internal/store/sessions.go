package store

import (
	"context"
	"database/sql"
	"errors"
	"time"

	"crystdo/server/internal/auth"
)

// SessionRepo 实现 auth.SessionStore（refresh_tokens 表）。
type SessionRepo struct {
	db *sql.DB
}

func NewSessionRepo(db *sql.DB) *SessionRepo { return &SessionRepo{db: db} }

func (r *SessionRepo) Create(ctx context.Context, s *auth.Session) error {
	_, err := r.db.ExecContext(ctx,
		`INSERT INTO refresh_tokens
		   (id, user_id, family_id, token_hash, issued_at, expires_at, user_agent, ip)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
		s.ID, s.UserID, s.FamilyID, s.TokenHash, s.IssuedAt.UTC(), s.ExpiresAt.UTC(), s.UserAgent, s.IP,
	)
	return err
}

func (r *SessionRepo) ByTokenHash(ctx context.Context, hash []byte) (*auth.Session, error) {
	var (
		s         auth.Session
		used      sql.NullTime
		revoked   sql.NullTime
		replaced  sql.NullString
	)
	err := r.db.QueryRowContext(ctx,
		`SELECT id, user_id, family_id, token_hash, issued_at, expires_at, used_at, revoked_at, replaced_by, user_agent, ip
		 FROM refresh_tokens WHERE token_hash = ?`, hash,
	).Scan(&s.ID, &s.UserID, &s.FamilyID, &s.TokenHash, &s.IssuedAt, &s.ExpiresAt, &used, &revoked, &replaced, &s.UserAgent, &s.IP)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, auth.ErrNotFound
		}
		return nil, err
	}
	if used.Valid {
		t := used.Time
		s.UsedAt = &t
	}
	if revoked.Valid {
		t := revoked.Time
		s.RevokedAt = &t
	}
	s.ReplacedBy = replaced.String
	return &s, nil
}

func (r *SessionRepo) MarkUsed(ctx context.Context, id string, at time.Time) error {
	_, err := r.db.ExecContext(ctx, `UPDATE refresh_tokens SET used_at = ? WHERE id = ? AND used_at IS NULL`, at.UTC(), id)
	return err
}

func (r *SessionRepo) Revoke(ctx context.Context, id string, at time.Time) error {
	_, err := r.db.ExecContext(ctx, `UPDATE refresh_tokens SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL`, at.UTC(), id)
	return err
}

func (r *SessionRepo) RevokeFamily(ctx context.Context, familyID string, at time.Time) error {
	_, err := r.db.ExecContext(ctx, `UPDATE refresh_tokens SET revoked_at = ? WHERE family_id = ? AND revoked_at IS NULL`, at.UTC(), familyID)
	return err
}

func (r *SessionRepo) RevokeAllForUser(ctx context.Context, userID string, at time.Time) error {
	_, err := r.db.ExecContext(ctx, `UPDATE refresh_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL`, at.UTC(), userID)
	return err
}
