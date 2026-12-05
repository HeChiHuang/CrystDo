package auth

import (
	"errors"
	"sync"

	"golang.org/x/crypto/bcrypt"
)

const (
	MinPasswordLen = 8
	MaxPasswordLen = 72 // bcrypt 的上限，超过会被静默截断
	bcryptCost     = 12
)

// ErrWeakPassword 表示密码长度不合规。
var ErrWeakPassword = errors.New("密码长度必须是 8～72 字节")

// ValidatePassword 只检查长度；自用系统不做复杂度规则。
func ValidatePassword(p string) error {
	if len(p) < MinPasswordLen || len(p) > MaxPasswordLen {
		return ErrWeakPassword
	}
	return nil
}

// HashPassword 生成 bcrypt 哈希。cost 12，单次约 200～300ms。
func HashPassword(p string) ([]byte, error) {
	if err := ValidatePassword(p); err != nil {
		return nil, err
	}
	return bcrypt.GenerateFromPassword([]byte(p), bcryptCost)
}

// VerifyPassword 用常量时间比较哈希；空哈希一律失败（未设密码的账号不能登录）。
func VerifyPassword(hash []byte, p string) bool {
	if len(hash) == 0 {
		return false
	}
	return bcrypt.CompareHashAndPassword(hash, []byte(p)) == nil
}

// dummyHash 用于"用户不存在"时也做一次 bcrypt，避免靠响应时间枚举账号。
var dummyHash = sync.OnceValue(func() []byte {
	h, err := bcrypt.GenerateFromPassword([]byte("crystdo-timing-equalizer"), bcryptCost)
	if err != nil {
		return nil
	}
	return h
})
