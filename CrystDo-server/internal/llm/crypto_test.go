package llm

import (
	"bytes"
	"crypto/rand"
	"encoding/base64"
	"testing"
)

func newTestKey(t *testing.T) []byte {
	t.Helper()
	key := make([]byte, 32)
	if _, err := rand.Read(key); err != nil {
		t.Fatal(err)
	}
	return key
}

func TestEncryptDecryptRoundtrip(t *testing.T) {
	cipher, err := NewCipher(newTestKey(t))
	if err != nil {
		t.Fatal(err)
	}

	secret := "sk-1234567890abcdef"
	enc, err := cipher.Encrypt(secret)
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Contains(enc, []byte(secret)) {
		t.Fatal("密文里不应该出现明文")
	}

	got, err := cipher.Decrypt(enc)
	if err != nil {
		t.Fatal(err)
	}
	if got != secret {
		t.Fatalf("解密结果不对: %q", got)
	}
}

func TestDecryptWithWrongKeyFails(t *testing.T) {
	a, _ := NewCipher(newTestKey(t))
	b, _ := NewCipher(newTestKey(t))

	enc, _ := a.Encrypt("secret")
	if _, err := b.Decrypt(enc); err == nil {
		t.Fatal("用错主密钥应该失败")
	}
}

func TestDecryptTamperedFails(t *testing.T) {
	cipher, _ := NewCipher(newTestKey(t))
	enc, _ := cipher.Encrypt("secret")
	enc[len(enc)-1] ^= 0xff
	if _, err := cipher.Decrypt(enc); err == nil {
		t.Fatal("被篡改的密文应该失败")
	}
}

func TestNewCipherRejectsShortKey(t *testing.T) {
	if _, err := NewCipher([]byte("short")); err == nil {
		t.Fatal("非 32 字节主密钥应该报错")
	}
}

func TestParseMasterKey(t *testing.T) {
	raw := make([]byte, 32)
	for i := range raw {
		raw[i] = byte(i)
	}
	for _, encoded := range []string{
		base64.StdEncoding.EncodeToString(raw),
		base64.RawStdEncoding.EncodeToString(raw),
		base64.URLEncoding.EncodeToString(raw),
	} {
		got, err := ParseMasterKey(encoded)
		if err != nil {
			t.Fatalf("%q 应该能解析: %v", encoded, err)
		}
		if !bytes.Equal(got, raw) {
			t.Fatal("解析结果不一致")
		}
	}
	if _, err := ParseMasterKey("not-base64"); err == nil {
		t.Fatal("非法 base64 应该报错")
	}
	if key, err := ParseMasterKey(""); err != nil || key != nil {
		t.Fatal("空值应该返回 nil, nil")
	}
}
