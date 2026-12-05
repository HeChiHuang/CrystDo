package llm

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestClientChat(t *testing.T) {
	var (
		gotAuth string
		gotBody string
	)

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/v1/chat/completions" {
			t.Errorf("路径不对: %s", r.URL.Path)
		}
		gotAuth = r.Header.Get("Authorization")
		body, _ := io.ReadAll(r.Body)
		gotBody = string(body)

		w.Header().Set("Content-Type", "application/json")
		_, _ = io.WriteString(w, `{
			"model": "test-model",
			"choices": [{"message": {"content": "hello"}}],
			"usage": {"prompt_tokens": 3, "completion_tokens": 5}
		}`)
	}))
	defer srv.Close()

	client := NewClient(5 * time.Second)
	res, err := client.Chat(context.Background(), srv.URL+"/v1", "sk-test-key", "test-model", ChatRequest{
		Messages: []Message{{Role: "user", Content: "hi"}},
		JSONMode: true,
	})
	if err != nil {
		t.Fatalf("chat: %v", err)
	}
	if res.Content != "hello" || res.PromptTokens != 3 || res.CompletionTokens != 5 {
		t.Fatalf("结果不对: %+v", res)
	}
	if gotAuth != "Bearer sk-test-key" {
		t.Fatalf("Authorization 不对: %q", gotAuth)
	}
	if !strings.Contains(gotBody, `"response_format":{"type":"json_object"}`) {
		t.Fatalf("JSON 模式没带上: %s", gotBody)
	}
	if !strings.Contains(gotBody, `"model":"test-model"`) {
		t.Fatalf("model 没带上: %s", gotBody)
	}
}

func TestClientUpstreamError(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusUnauthorized)
		_, _ = io.WriteString(w, `{"error":{"message":"invalid api key"}}`)
	}))
	defer srv.Close()

	client := NewClient(5 * time.Second)
	_, err := client.Chat(context.Background(), srv.URL, "sk-bad", "m", ChatRequest{
		Messages: []Message{{Role: "user", Content: "hi"}},
	})
	if !errors.Is(err, ErrUpstream) {
		t.Fatalf("应该是 ErrUpstream, got %v", err)
	}
	if !strings.Contains(err.Error(), "401") {
		t.Fatalf("错误信息里应该有状态码: %v", err)
	}
}

func TestClientPingUsesTinyRequest(t *testing.T) {
	var gotBody string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		gotBody = string(body)
		_, _ = io.WriteString(w, `{"model":"m","choices":[{"message":{"content":"ok"}}]}`)
	}))
	defer srv.Close()

	if _, err := NewClient(5*time.Second).Ping(context.Background(), srv.URL, "sk-1", "m"); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(gotBody, `"max_tokens":1`) {
		t.Fatalf("ping 应该限制 max_tokens: %s", gotBody)
	}
}
