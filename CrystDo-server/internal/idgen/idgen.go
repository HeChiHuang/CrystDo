package idgen

import (
	"crypto/rand"
	"encoding/hex"
)

// New 返回带前缀的随机 ID，例如 idgen.New("tag_") → "tag_9f3c…"。
func New(prefix string) string {
	b := make([]byte, 10)
	if _, err := rand.Read(b); err != nil {
		return prefix + "fallback"
	}
	return prefix + hex.EncodeToString(b)
}
