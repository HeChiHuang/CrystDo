package llm

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"fmt"
)

// Cipher 用 AES-256-GCM 加密用户的 API Key。
// 主密钥来自环境变量（CRYSTDO_MASTER_KEY），永远不进数据库：
// 库被拖走时没有主密钥也解不开。
type Cipher struct {
	aead cipher.AEAD
}

func NewCipher(masterKey []byte) (*Cipher, error) {
	if len(masterKey) != 32 {
		return nil, fmt.Errorf("主密钥必须是 32 字节，当前 %d", len(masterKey))
	}
	block, err := aes.NewCipher(masterKey)
	if err != nil {
		return nil, err
	}
	aead, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	return &Cipher{aead: aead}, nil
}

// ParseMasterKey 接受 32 字节的 base64（标准或 URL 安全、带不带 padding 都行）。
func ParseMasterKey(raw string) ([]byte, error) {
	if raw == "" {
		return nil, nil
	}
	for _, enc := range []*base64.Encoding{
		base64.StdEncoding, base64.RawStdEncoding, base64.URLEncoding, base64.RawURLEncoding,
	} {
		if b, err := enc.DecodeString(raw); err == nil && len(b) == 32 {
			return b, nil
		}
	}
	return nil, errors.New("CRYSTDO_MASTER_KEY 必须是 32 字节的 base64")
}

// Encrypt 返回 nonce || ciphertext。
func (c *Cipher) Encrypt(plaintext string) ([]byte, error) {
	nonce := make([]byte, c.aead.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		return nil, err
	}
	return c.aead.Seal(nonce, nonce, []byte(plaintext), nil), nil
}

func (c *Cipher) Decrypt(sealed []byte) (string, error) {
	nonceSize := c.aead.NonceSize()
	if len(sealed) < nonceSize {
		return "", errors.New("密文太短")
	}
	plain, err := c.aead.Open(nil, sealed[:nonceSize], sealed[nonceSize:], nil)
	if err != nil {
		return "", errors.New("解密失败（主密钥不匹配或数据损坏）")
	}
	return string(plain), nil
}
