package auth

import "time"

// User 是登录与鉴权需要的用户视图。PasswordHash 不会出现在 JSON 里。
type User struct {
	ID             string     `json:"id"`
	Handle         string     `json:"handle"`
	DisplayName    string     `json:"display_name"`
	Bio            string     `json:"bio"`
	AvatarURL      string     `json:"avatar_url"`
	PasswordHash   []byte     `json:"-"`
	LibraryVersion int64      `json:"library_version"`
	DisabledAt     *time.Time `json:"-"`
}

// Session 对应 refresh_tokens 表的一行。
type Session struct {
	ID         string
	UserID     string
	FamilyID   string
	TokenHash  []byte
	IssuedAt   time.Time
	ExpiresAt  time.Time
	UsedAt     *time.Time
	RevokedAt  *time.Time
	ReplacedBy string
	UserAgent  string
	IP         string
}
