package auth

import (
	"context"
	"errors"
	"sync"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

/* ---------------- 测试替身 ---------------- */

type fakeUsers struct {
	byHandle map[string]*User
	byID     map[string]*User
}

func newFakeUsers(users ...*User) *fakeUsers {
	f := &fakeUsers{byHandle: map[string]*User{}, byID: map[string]*User{}}
	for _, u := range users {
		f.byHandle[u.Handle] = u
		f.byID[u.ID] = u
	}
	return f
}

func (f *fakeUsers) ByHandle(_ context.Context, handle string) (*User, error) {
	if u, ok := f.byHandle[handle]; ok {
		return u, nil
	}
	return nil, ErrNotFound
}

func (f *fakeUsers) ByID(_ context.Context, id string) (*User, error) {
	if u, ok := f.byID[id]; ok {
		return u, nil
	}
	return nil, ErrNotFound
}

func (f *fakeUsers) Create(_ context.Context, u *User) error {
	f.byHandle[u.Handle] = u
	f.byID[u.ID] = u
	return nil
}

func (f *fakeUsers) UpdatePassword(_ context.Context, id string, hash []byte, _ time.Time) error {
	u, ok := f.byID[id]
	if !ok {
		return ErrNotFound
	}
	u.PasswordHash = hash
	return nil
}

type fakeSessions struct {
	mu     sync.Mutex
	byID   map[string]*Session
	byHash map[string]*Session
}

func newFakeSessions() *fakeSessions {
	return &fakeSessions{byID: map[string]*Session{}, byHash: map[string]*Session{}}
}

func (f *fakeSessions) Create(_ context.Context, s *Session) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	cp := *s
	f.byID[s.ID] = &cp
	f.byHash[string(s.TokenHash)] = &cp
	return nil
}

func (f *fakeSessions) ByTokenHash(_ context.Context, hash []byte) (*Session, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if s, ok := f.byHash[string(hash)]; ok {
		return s, nil
	}
	return nil, ErrNotFound
}

func (f *fakeSessions) MarkUsed(_ context.Context, id string, at time.Time) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	if s, ok := f.byID[id]; ok {
		t := at
		s.UsedAt = &t
	}
	return nil
}

func (f *fakeSessions) Revoke(_ context.Context, id string, at time.Time) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	if s, ok := f.byID[id]; ok {
		t := at
		s.RevokedAt = &t
	}
	return nil
}

func (f *fakeSessions) RevokeFamily(_ context.Context, familyID string, at time.Time) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	for _, s := range f.byID {
		if s.FamilyID == familyID {
			t := at
			s.RevokedAt = &t
		}
	}
	return nil
}

func (f *fakeSessions) RevokeAllForUser(_ context.Context, userID string, at time.Time) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	for _, s := range f.byID {
		if s.UserID == userID {
			t := at
			s.RevokedAt = &t
		}
	}
	return nil
}

/* ---------------- 辅助 ---------------- */

func testService(t *testing.T, users *fakeUsers, sessions *fakeSessions) (*Service, *fakeUsers) {
	t.Helper()
	signer, err := NewSigner([]byte("0123456789abcdef0123456789abcdef"), nil, "crystdo", "crystdo-api", 15*time.Minute)
	if err != nil {
		t.Fatalf("new signer: %v", err)
	}
	svc := NewService(users, sessions, signer, NewLimiter(5, 15*time.Minute), 15*time.Minute, 30*24*time.Hour)
	return svc, users
}

func seededUser(t *testing.T, password string) *User {
	t.Helper()
	hash, err := HashPassword(password)
	if err != nil {
		t.Fatalf("hash: %v", err)
	}
	return &User{ID: "u_test", Handle: "tester", DisplayName: "Tester", PasswordHash: hash, LibraryVersion: 1}
}

/* ---------------- 密码 ---------------- */

func TestPasswordHashAndVerify(t *testing.T) {
	hash, err := HashPassword("correct-horse")
	if err != nil {
		t.Fatalf("hash: %v", err)
	}
	if !VerifyPassword(hash, "correct-horse") {
		t.Fatal("正确密码应该通过")
	}
	if VerifyPassword(hash, "wrong") {
		t.Fatal("错误密码不应该通过")
	}
	if VerifyPassword(nil, "anything") {
		t.Fatal("空哈希（未设密码）不应该通过")
	}
	if _, err := HashPassword("short"); !errors.Is(err, ErrWeakPassword) {
		t.Fatalf("过短密码应返回 ErrWeakPassword, got %v", err)
	}
	if _, err := HashPassword(string(make([]byte, 73))); !errors.Is(err, ErrWeakPassword) {
		t.Fatalf("超过 72 字节应返回 ErrWeakPassword, got %v", err)
	}
}

/* ---------------- JWT ---------------- */

func TestJWTVerify(t *testing.T) {
	signer, err := NewSigner([]byte("0123456789abcdef0123456789abcdef"), nil, "crystdo", "crystdo-api", time.Minute)
	if err != nil {
		t.Fatal(err)
	}
	token, _, err := signer.Sign("u_1", "tester")
	if err != nil {
		t.Fatal(err)
	}
	claims, err := signer.Verify(token)
	if err != nil {
		t.Fatalf("verify: %v", err)
	}
	if claims.Subject != "u_1" || claims.Handle != "tester" {
		t.Fatalf("claims 不对: %+v", claims)
	}
}

func TestJWTRejectsBadTokens(t *testing.T) {
	signer, _ := NewSigner([]byte("0123456789abcdef0123456789abcdef"), nil, "crystdo", "crystdo-api", time.Minute)

	if _, err := signer.Verify("not-a-token"); !errors.Is(err, ErrInvalidToken) {
		t.Fatalf("乱码应被拒绝, got %v", err)
	}

	// alg=none 必须被拒绝
	none := jwt.NewWithClaims(jwt.SigningMethodNone, jwt.RegisteredClaims{Subject: "u_1"})
	raw, err := none.SignedString(jwt.UnsafeAllowNoneSignatureType)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := signer.Verify(raw); !errors.Is(err, ErrInvalidToken) {
		t.Fatalf("alg=none 必须被拒绝, got %v", err)
	}

	// 过期 token
	expired, _ := NewSigner([]byte("0123456789abcdef0123456789abcdef"), nil, "crystdo", "crystdo-api", -time.Minute)
	rawExpired, _, _ := expired.Sign("u_1", "tester")
	if _, err := signer.Verify(rawExpired); !errors.Is(err, ErrTokenExpired) {
		t.Fatalf("过期 token 应返回 ErrTokenExpired, got %v", err)
	}

	// 旧密钥轮换：用 previous 验签
	prev, _ := NewSigner([]byte("previous-secret-0123456789abcdefgh"), nil, "crystdo", "crystdo-api", time.Minute)
	rawPrev, _, _ := prev.Sign("u_2", "tester")
	rotated, _ := NewSigner([]byte("0123456789abcdef0123456789abcdef"), []byte("previous-secret-0123456789abcdefgh"), "crystdo", "crystdo-api", time.Minute)
	if _, err := rotated.Verify(rawPrev); err != nil {
		t.Fatalf("旧密钥签的 token 在过渡期应能验签, got %v", err)
	}
}

/* ---------------- 登录 ---------------- */

func TestLoginInvalidCredentials(t *testing.T) {
	svc, _ := testService(t, newFakeUsers(seededUser(t, "right-password")), newFakeSessions())

	if _, err := svc.Login(context.Background(), "tester", "wrong", "ua", "127.0.0.1"); !errors.Is(err, ErrInvalidCredentials) {
		t.Fatalf("错密码应返回 ErrInvalidCredentials, got %v", err)
	}
	if _, err := svc.Login(context.Background(), "nobody", "whatever", "ua", "127.0.0.1"); !errors.Is(err, ErrInvalidCredentials) {
		t.Fatalf("未知账号应返回 ErrInvalidCredentials, got %v", err)
	}
}

func TestLoginRateLimit(t *testing.T) {
	svc, _ := testService(t, newFakeUsers(seededUser(t, "right-password")), newFakeSessions())
	ctx := context.Background()

	for i := 0; i < 5; i++ {
		if _, err := svc.Login(ctx, "tester", "wrong", "ua", "10.0.0.1"); !errors.Is(err, ErrInvalidCredentials) {
			t.Fatalf("第 %d 次应仍是密码错误, got %v", i+1, err)
		}
	}
	if _, err := svc.Login(ctx, "tester", "right-password", "ua", "10.0.0.1"); !errors.Is(err, ErrTooManyAttempts) {
		t.Fatalf("第 6 次应被限流, got %v", err)
	}
}

func TestLoginSuccess(t *testing.T) {
	svc, _ := testService(t, newFakeUsers(seededUser(t, "right-password")), newFakeSessions())

	res, err := svc.Login(context.Background(), "tester", "right-password", "ua", "127.0.0.1")
	if err != nil {
		t.Fatalf("login: %v", err)
	}
	if res.AccessToken == "" || res.RefreshToken == "" || res.ExpiresIn != 900 {
		t.Fatalf("返回不完整: %+v", res)
	}
	if res.User.PasswordHash == nil {
		// 内部字段可以有，但 JSON 里不能出现（见 types.go 的 json:"-"）
		t.Log("ok")
	}

	u, err := svc.Authenticate(context.Background(), res.AccessToken)
	if err != nil || u.ID != "u_test" {
		t.Fatalf("authenticate: %v %+v", err, u)
	}
}

/* ---------------- 刷新与撤销 ---------------- */

func TestRefreshRotationAndReuse(t *testing.T) {
	sessions := newFakeSessions()
	svc, _ := testService(t, newFakeUsers(seededUser(t, "right-password")), sessions)
	ctx := context.Background()

	login, err := svc.Login(ctx, "tester", "right-password", "ua", "127.0.0.1")
	if err != nil {
		t.Fatal(err)
	}

	refreshed, err := svc.Refresh(ctx, login.RefreshToken, "ua", "127.0.0.1")
	if err != nil {
		t.Fatalf("refresh: %v", err)
	}
	if refreshed.RefreshToken == login.RefreshToken {
		t.Fatal("刷新后 refresh token 必须变化（旋转）")
	}

	// 重放旧 token：视为泄露，整条 family 撤销
	if _, err := svc.Refresh(ctx, login.RefreshToken, "ua", "127.0.0.1"); !errors.Is(err, ErrTokenReused) {
		t.Fatalf("旧 token 重放应返回 ErrTokenReused, got %v", err)
	}
	if _, err := svc.Refresh(ctx, refreshed.RefreshToken, "ua", "127.0.0.1"); !errors.Is(err, ErrUnauthorized) {
		t.Fatalf("family 应被整体撤销, got %v", err)
	}
}

func TestLogoutRevokesRefresh(t *testing.T) {
	svc, _ := testService(t, newFakeUsers(seededUser(t, "right-password")), newFakeSessions())
	ctx := context.Background()

	login, _ := svc.Login(ctx, "tester", "right-password", "ua", "127.0.0.1")
	if err := svc.Logout(ctx, login.RefreshToken); err != nil {
		t.Fatalf("logout: %v", err)
	}
	if _, err := svc.Refresh(ctx, login.RefreshToken, "ua", "127.0.0.1"); !errors.Is(err, ErrUnauthorized) {
		t.Fatalf("登出后刷新应失败, got %v", err)
	}
}

func TestChangePasswordRevokesSessions(t *testing.T) {
	users := newFakeUsers(seededUser(t, "old-password"))
	svc, _ := testService(t, users, newFakeSessions())
	ctx := context.Background()

	login, _ := svc.Login(ctx, "tester", "old-password", "ua", "127.0.0.1")

	if err := svc.ChangePassword(ctx, "u_test", "wrong-old", "new-password"); !errors.Is(err, ErrInvalidCredentials) {
		t.Fatalf("旧密码不对应拒绝, got %v", err)
	}
	if err := svc.ChangePassword(ctx, "u_test", "old-password", "new-password"); err != nil {
		t.Fatalf("change password: %v", err)
	}
	if _, err := svc.Refresh(ctx, login.RefreshToken, "ua", "127.0.0.1"); !errors.Is(err, ErrUnauthorized) {
		t.Fatalf("改密码后旧 refresh 应失效, got %v", err)
	}
	if _, err := svc.Login(ctx, "tester", "old-password", "ua", "127.0.0.1"); !errors.Is(err, ErrInvalidCredentials) {
		t.Fatalf("旧密码应不能登录, got %v", err)
	}
	if _, err := svc.Login(ctx, "tester", "new-password", "ua", "127.0.0.1"); err != nil {
		t.Fatalf("新密码应能登录, got %v", err)
	}
}

/* ---------------- 限流器 ---------------- */

func TestLimiterWindow(t *testing.T) {
	now := time.Now()
	l := NewLimiter(2, time.Minute)
	l.now = func() time.Time { return now }

	l.Fail("k")
	l.Fail("k")
	if l.Allow("k") {
		t.Fatal("达到上限后应拒绝")
	}
	now = now.Add(2 * time.Minute)
	if !l.Allow("k") {
		t.Fatal("窗口过期后应恢复")
	}
	l.Fail("k")
	l.Reset("k")
	if !l.Allow("k") {
		t.Fatal("Reset 后应立即恢复")
	}
}
