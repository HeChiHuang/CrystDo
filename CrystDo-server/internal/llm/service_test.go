package llm

import (
	"bytes"
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

type fakeStore struct {
	items map[string]*Provider
}

func newFakeStore() *fakeStore { return &fakeStore{items: map[string]*Provider{}} }

func (f *fakeStore) List(_ context.Context, userID string) ([]Provider, error) {
	var out []Provider
	for _, p := range f.items {
		if p.UserID == userID {
			out = append(out, *p)
		}
	}
	return out, nil
}

func (f *fakeStore) Get(_ context.Context, userID, id string) (*Provider, error) {
	p, ok := f.items[id]
	if !ok || p.UserID != userID {
		return nil, ErrNotFound
	}
	return p, nil
}

func (f *fakeStore) GetDefault(_ context.Context, userID string) (*Provider, error) {
	for _, p := range f.items {
		if p.UserID == userID && p.IsDefault {
			return p, nil
		}
	}
	return nil, ErrNotFound
}

func (f *fakeStore) Create(_ context.Context, p *Provider) error {
	if len(f.items) == 0 {
		p.IsDefault = true
	}
	if p.IsDefault {
		for _, other := range f.items {
			other.IsDefault = false
		}
	}
	f.items[p.ID] = p
	return nil
}

func (f *fakeStore) Update(_ context.Context, p *Provider) error {
	if _, ok := f.items[p.ID]; !ok {
		return ErrNotFound
	}
	f.items[p.ID] = p
	return nil
}

func (f *fakeStore) Delete(_ context.Context, userID, id string) error {
	delete(f.items, id)
	return nil
}

func newTestService(t *testing.T, store ProviderStore) (*Service, *Cipher) {
	t.Helper()
	cipher, err := NewCipher(newTestKey(t))
	if err != nil {
		t.Fatal(err)
	}
	return NewService(store, cipher, NewClient(5*time.Second)), cipher
}

func TestCreateMasksAndEncryptsKey(t *testing.T) {
	store := newFakeStore()
	svc, cipher := newTestService(t, store)

	const secret = "sk-1234567890abcdef"
	view, err := svc.Create(context.Background(), "u1", ProviderInput{
		Name:    "DeepSeek",
		BaseURL: "https://api.deepseek.com/v1/",
		Model:   "deepseek-chat",
		APIKey:  secret,
	})
	if err != nil {
		t.Fatalf("create: %v", err)
	}

	if view.KeyHint == secret || strings.Contains(view.KeyHint, "1234567890") {
		t.Fatalf("返回值里不能带明文 key: %q", view.KeyHint)
	}
	if !view.IsDefault {
		t.Fatal("第一个 provider 应该自动成为默认")
	}
	if view.BaseURL != "https://api.deepseek.com/v1" {
		t.Fatalf("base_url 应该去掉尾部斜杠: %q", view.BaseURL)
	}

	stored := store.items[view.ID]
	if bytes.Contains(stored.APIKeyEnc, []byte(secret)) {
		t.Fatal("库里不能存明文")
	}
	got, err := cipher.Decrypt(stored.APIKeyEnc)
	if err != nil || got != secret {
		t.Fatalf("解密失败: %v %q", err, got)
	}
}

func TestCreateRejectsInvalidInput(t *testing.T) {
	svc, _ := newTestService(t, newFakeStore())

	cases := []ProviderInput{
		{Name: "", BaseURL: "https://x.com", Model: "m", APIKey: "sk-12345678"},
		{Name: "x", BaseURL: "ftp://x.com", Model: "m", APIKey: "sk-12345678"},
		{Name: "x", BaseURL: "https://x.com", Model: "", APIKey: "sk-12345678"},
		{Name: "x", BaseURL: "https://x.com", Model: "m", APIKey: ""},
		{Name: "x", BaseURL: "https://x.com", Model: "m", APIKey: "short"},
	}
	for i, in := range cases {
		if _, err := svc.Create(context.Background(), "u1", in); !errors.Is(err, ErrInvalid) {
			t.Fatalf("case %d 应该返回 ErrInvalid, got %v", i, err)
		}
	}
}

func TestChatUsesDefaultProvider(t *testing.T) {
	var gotAuth, gotBody string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotAuth = r.Header.Get("Authorization")
		body, _ := io.ReadAll(r.Body)
		gotBody = string(body)
		_, _ = io.WriteString(w, `{"model":"m","choices":[{"message":{"content":"pong"}}],"usage":{"prompt_tokens":1,"completion_tokens":1}}`)
	}))
	defer srv.Close()

	svc, _ := newTestService(t, newFakeStore())
	if _, err := svc.Create(context.Background(), "u1", ProviderInput{
		Name:    "Mock",
		BaseURL: srv.URL,
		Model:   "m",
		APIKey:  "sk-mock-12345678",
	}); err != nil {
		t.Fatal(err)
	}

	res, err := svc.Chat(context.Background(), "u1", ChatRequest{
		Messages: []Message{{Role: "user", Content: "ping"}},
	})
	if err != nil {
		t.Fatalf("chat: %v", err)
	}
	if res.Content != "pong" {
		t.Fatalf("内容不对: %q", res.Content)
	}
	if gotAuth != "Bearer sk-mock-12345678" {
		t.Fatalf("key 没解密对: %q", gotAuth)
	}
	if !strings.Contains(gotBody, `"max_tokens":2048`) {
		t.Fatalf("默认 max_tokens 应该补上: %s", gotBody)
	}
}

func TestChatWithoutProvider(t *testing.T) {
	svc, _ := newTestService(t, newFakeStore())
	_, err := svc.Chat(context.Background(), "u1", ChatRequest{
		Messages: []Message{{Role: "user", Content: "hi"}},
	})
	if !errors.Is(err, ErrNoDefault) {
		t.Fatalf("应该是 ErrNoDefault, got %v", err)
	}
}

func TestUpdateKeepsKeyWhenEmpty(t *testing.T) {
	store := newFakeStore()
	svc, cipher := newTestService(t, store)

	created, err := svc.Create(context.Background(), "u1", ProviderInput{
		Name: "A", BaseURL: "https://a.example.com", Model: "m1", APIKey: "sk-aaaaaaaaaaaa",
	})
	if err != nil {
		t.Fatal(err)
	}

	updated, err := svc.Update(context.Background(), "u1", created.ID, ProviderInput{
		Name: "B", BaseURL: "https://b.example.com", Model: "m2",
	})
	if err != nil {
		t.Fatal(err)
	}
	if updated.Name != "B" || updated.Model != "m2" {
		t.Fatalf("字段没更新: %+v", updated)
	}
	key, err := cipher.Decrypt(store.items[created.ID].APIKeyEnc)
	if err != nil || key != "sk-aaaaaaaaaaaa" {
		t.Fatalf("空 api_key 应该保留原 key: %v %q", err, key)
	}
}
