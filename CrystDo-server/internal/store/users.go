package store

import (
	"context"
	"database/sql"
	"errors"
	"time"

	"crystdo/server/internal/auth"
)

// UserRepo 实现 auth.UserStore。
type UserRepo struct {
	db *sql.DB
}

func NewUserRepo(db *sql.DB) *UserRepo { return &UserRepo{db: db} }

const userColumns = `id, handle, display_name, bio, avatar_url, password_hash, library_version, disabled_at`

type scanner interface {
	Scan(dest ...any) error
}

func scanUser(row scanner) (*auth.User, error) {
	var (
		u        auth.User
		hash     string
		disabled sql.NullTime
	)
	err := row.Scan(&u.ID, &u.Handle, &u.DisplayName, &u.Bio, &u.AvatarURL, &hash, &u.LibraryVersion, &disabled)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, auth.ErrNotFound
		}
		return nil, err
	}
	u.PasswordHash = []byte(hash)
	if disabled.Valid {
		t := disabled.Time
		u.DisabledAt = &t
	}
	return &u, nil
}

func (r *UserRepo) ByHandle(ctx context.Context, handle string) (*auth.User, error) {
	row := r.db.QueryRowContext(ctx, `SELECT `+userColumns+` FROM users WHERE handle = ?`, handle)
	return scanUser(row)
}

func (r *UserRepo) ByID(ctx context.Context, id string) (*auth.User, error) {
	row := r.db.QueryRowContext(ctx, `SELECT `+userColumns+` FROM users WHERE id = ?`, id)
	return scanUser(row)
}

func (r *UserRepo) Create(ctx context.Context, u *auth.User) error {
	_, err := r.db.ExecContext(ctx,
		`INSERT INTO users (id, handle, display_name, bio, avatar_url, password_hash) VALUES (?, ?, ?, ?, ?, ?)`,
		u.ID, u.Handle, u.DisplayName, u.Bio, u.AvatarURL, string(u.PasswordHash),
	)
	return err
}

func (r *UserRepo) UpdatePassword(ctx context.Context, id string, hash []byte, at time.Time) error {
	_, err := r.db.ExecContext(ctx,
		`UPDATE users SET password_hash = ?, password_updated_at = ? WHERE id = ?`,
		string(hash), at.UTC(), id,
	)
	return err
}
