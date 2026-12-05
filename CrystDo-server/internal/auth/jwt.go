package auth

import (
	"errors"
	"fmt"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

// Claims 是 access token 的载荷。不要放敏感信息：JWT 只是签名，不是加密。
type Claims struct {
	Handle string `json:"handle"`
	jwt.RegisteredClaims
}

// Signer 负责签发和校验 access token。
type Signer struct {
	secret   []byte
	previous []byte
	issuer   string
	audience string
	ttl      time.Duration
	now      func() time.Time
}

// NewSigner 要求密钥至少 32 字节。
func NewSigner(secret, previous []byte, issuer, audience string, ttl time.Duration) (*Signer, error) {
	if len(secret) < 32 {
		return nil, fmt.Errorf("JWT 密钥至少 32 字节，当前 %d", len(secret))
	}
	return &Signer{
		secret:   secret,
		previous: previous,
		issuer:   issuer,
		audience: audience,
		ttl:      ttl,
		now:      time.Now,
	}, nil
}

// Sign 签发 access token，返回 token 与过期时间。
func (s *Signer) Sign(userID, handle string) (string, time.Time, error) {
	now := s.now().UTC()
	exp := now.Add(s.ttl)
	claims := Claims{
		Handle: handle,
		RegisteredClaims: jwt.RegisteredClaims{
			Subject:   userID,
			Issuer:    s.issuer,
			Audience:  jwt.ClaimStrings{s.audience},
			IssuedAt:  jwt.NewNumericDate(now),
			NotBefore: jwt.NewNumericDate(now),
			ExpiresAt: jwt.NewNumericDate(exp),
			ID:        NewID("jti_"),
		},
	}
	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	signed, err := token.SignedString(s.secret)
	if err != nil {
		return "", time.Time{}, err
	}
	return signed, exp, nil
}

// Verify 校验签名与标准声明，区分"过期"和"非法"。
func (s *Signer) Verify(raw string) (*Claims, error) {
	opts := []jwt.ParserOption{
		jwt.WithValidMethods([]string{"HS256"}), // 拒绝 none / RS256 等
		jwt.WithIssuer(s.issuer),
		jwt.WithAudience(s.audience),
		jwt.WithExpirationRequired(),
		jwt.WithLeeway(60 * time.Second),
	}

	claims := &Claims{}
	_, err := jwt.ParseWithClaims(raw, claims, func(t *jwt.Token) (any, error) {
		return s.secret, nil
	}, opts...)
	if err == nil {
		return claims, nil
	}

	if errors.Is(err, jwt.ErrTokenExpired) {
		return nil, ErrTokenExpired
	}

	// 密钥轮换过渡期：旧密钥签的 token 仍然接受
	if len(s.previous) > 0 {
		oldClaims := &Claims{}
		if _, oldErr := jwt.ParseWithClaims(raw, oldClaims, func(t *jwt.Token) (any, error) {
			return s.previous, nil
		}, opts...); oldErr == nil {
			return oldClaims, nil
		}
	}

	return nil, ErrInvalidToken
}
