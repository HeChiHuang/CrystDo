package auth

import (
	"context"
	"errors"
	"strings"
	"time"
)

// 领域错误：httpapi 只按这些值映射状态码，不解析错误文本。
var (
	ErrNotFound           = errors.New("not found")
	ErrInvalidCredentials = errors.New("invalid credentials")
	ErrTooManyAttempts    = errors.New("too many attempts")
	ErrUnauthorized       = errors.New("unauthorized")
	ErrInvalidToken       = errors.New("invalid token")
	ErrTokenExpired       = errors.New("token expired")
	ErrTokenReused        = errors.New("refresh token reused")
	ErrUserDisabled       = errors.New("user disabled")
)

// UserStore 是 users 表的最小接口。
type UserStore interface {
	ByHandle(ctx context.Context, handle string) (*User, error)
	ByID(ctx context.Context, id string) (*User, error)
	Create(ctx context.Context, u *User) error
	UpdatePassword(ctx context.Context, id string, hash []byte, at time.Time) error
}

// SessionStore 是 refresh_tokens 表的最小接口。
type SessionStore interface {
	Create(ctx context.Context, s *Session) error
	ByTokenHash(ctx context.Context, hash []byte) (*Session, error)
	MarkUsed(ctx context.Context, id string, at time.Time) error
	Revoke(ctx context.Context, id string, at time.Time) error
	RevokeFamily(ctx context.Context, familyID string, at time.Time) error
	RevokeAllForUser(ctx context.Context, userID string, at time.Time) error
}

// LoginResult 是登录和刷新接口的响应体。
type LoginResult struct {
	AccessToken  string `json:"access_token"`
	TokenType    string `json:"token_type"`
	ExpiresIn    int    `json:"expires_in"`
	RefreshToken string `json:"refresh_token"`
	User         *User  `json:"user"`
}

// Service 把密码、JWT、会话拼起来，httpapi 只跟它打交道。
type Service struct {
	users      UserStore
	sessions   SessionStore
	signer     *Signer
	limiter    *Limiter
	accessTTL  time.Duration
	refreshTTL time.Duration
	now        func() time.Time
}

func NewService(users UserStore, sessions SessionStore, signer *Signer, limiter *Limiter, accessTTL, refreshTTL time.Duration) *Service {
	return &Service{
		users:      users,
		sessions:   sessions,
		signer:     signer,
		limiter:    limiter,
		accessTTL:  accessTTL,
		refreshTTL: refreshTTL,
		now:        time.Now,
	}
}

// Login 校验密码并签发一对令牌。失败会累计限流计数。
func (s *Service) Login(ctx context.Context, handle, password, userAgent, ip string) (*LoginResult, error) {
	handleKey := "login:handle:" + strings.ToLower(handle)
	ipKey := "login:ip:" + ip

	if !s.limiter.Allow(handleKey) || !s.limiter.Allow(ipKey) {
		return nil, ErrTooManyAttempts
	}

	u, err := s.users.ByHandle(ctx, handle)
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			VerifyPassword(dummyHash(), password) // 让耗时和真实用户一致
			s.limiter.Fail(handleKey)
			s.limiter.Fail(ipKey)
			return nil, ErrInvalidCredentials
		}
		return nil, err
	}

	if u.DisabledAt != nil {
		return nil, ErrUserDisabled
	}
	if !VerifyPassword(u.PasswordHash, password) {
		s.limiter.Fail(handleKey)
		s.limiter.Fail(ipKey)
		return nil, ErrInvalidCredentials
	}

	s.limiter.Reset(handleKey)
	s.limiter.Reset(ipKey)
	return s.issue(ctx, u, NewID("fam_"), userAgent, ip)
}

// Refresh 用一个 refresh token 换新的 access + refresh（旋转）。
// 若发现 token 已被使用过，视为泄露，撤销整条 family。
func (s *Service) Refresh(ctx context.Context, raw, userAgent, ip string) (*LoginResult, error) {
	sess, err := s.sessions.ByTokenHash(ctx, HashRefreshToken(raw))
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			return nil, ErrUnauthorized
		}
		return nil, err
	}

	now := s.now().UTC()
	if sess.RevokedAt != nil {
		return nil, ErrUnauthorized
	}
	if sess.UsedAt != nil {
		_ = s.sessions.RevokeFamily(ctx, sess.FamilyID, now)
		return nil, ErrTokenReused
	}
	if !sess.ExpiresAt.After(now) {
		return nil, ErrTokenExpired
	}

	u, err := s.users.ByID(ctx, sess.UserID)
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			return nil, ErrUnauthorized
		}
		return nil, err
	}
	if u.DisabledAt != nil {
		return nil, ErrUserDisabled
	}

	if err := s.sessions.MarkUsed(ctx, sess.ID, now); err != nil {
		return nil, err
	}

	res, _, err := s.issueWithID(ctx, u, sess.FamilyID, userAgent, ip)
	if err != nil {
		return nil, err
	}
	return res, nil
}

// Logout 撤销某个 refresh token（幂等）。
func (s *Service) Logout(ctx context.Context, raw string) error {
	sess, err := s.sessions.ByTokenHash(ctx, HashRefreshToken(raw))
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			return nil
		}
		return err
	}
	return s.sessions.Revoke(ctx, sess.ID, s.now().UTC())
}

// LogoutAll 撤销该用户所有设备的 refresh token。
func (s *Service) LogoutAll(ctx context.Context, userID string) error {
	return s.sessions.RevokeAllForUser(ctx, userID, s.now().UTC())
}

// ChangePassword 校验旧密码、写入新哈希，并踢掉其他设备。
func (s *Service) ChangePassword(ctx context.Context, userID, oldPassword, newPassword string) error {
	u, err := s.users.ByID(ctx, userID)
	if err != nil {
		return err
	}
	if !VerifyPassword(u.PasswordHash, oldPassword) {
		return ErrInvalidCredentials
	}
	hash, err := HashPassword(newPassword)
	if err != nil {
		return err
	}
	now := s.now().UTC()
	if err := s.users.UpdatePassword(ctx, u.ID, hash, now); err != nil {
		return err
	}
	return s.sessions.RevokeAllForUser(ctx, u.ID, now)
}

// Authenticate 校验 access token 并加载用户。
func (s *Service) Authenticate(ctx context.Context, raw string) (*User, error) {
	claims, err := s.signer.Verify(raw)
	if err != nil {
		return nil, err
	}
	u, err := s.users.ByID(ctx, claims.Subject)
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			return nil, ErrUnauthorized
		}
		return nil, err
	}
	if u.DisabledAt != nil {
		return nil, ErrUserDisabled
	}
	return u, nil
}

func (s *Service) issue(ctx context.Context, u *User, familyID, userAgent, ip string) (*LoginResult, error) {
	res, _, err := s.issueWithID(ctx, u, familyID, userAgent, ip)
	return res, err
}

func (s *Service) issueWithID(ctx context.Context, u *User, familyID, userAgent, ip string) (*LoginResult, string, error) {
	access, _, err := s.signer.Sign(u.ID, u.Handle)
	if err != nil {
		return nil, "", err
	}

	rawRefresh, hash, err := NewRefreshToken()
	if err != nil {
		return nil, "", err
	}

	now := s.now().UTC()
	sess := &Session{
		ID:        NewID("rt_"),
		UserID:    u.ID,
		FamilyID:  familyID,
		TokenHash: hash,
		IssuedAt:  now,
		ExpiresAt: now.Add(s.refreshTTL),
		UserAgent: truncate(userAgent, 255),
		IP:        truncate(ip, 45),
	}
	if err := s.sessions.Create(ctx, sess); err != nil {
		return nil, "", err
	}

	return &LoginResult{
		AccessToken:  access,
		TokenType:    "Bearer",
		ExpiresIn:    int(s.accessTTL.Seconds()),
		RefreshToken: rawRefresh,
		User:         u,
	}, sess.ID, nil
}

func truncate(s string, max int) string {
	if len(s) <= max {
		return s
	}
	return s[:max]
}
