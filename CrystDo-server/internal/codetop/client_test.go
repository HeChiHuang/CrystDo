package codetop

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"
)

const sampleJSON = `{"count":1,"list":[{"value":765,"time":"2026-12-02T16:00:00Z",
"leetcode":{"question_id":206,"frontend_question_id":"206","title":"反转链表","level":1}}]}`

func TestSearchParsesFields(t *testing.T) {
	var hits int
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits++
		if got := r.URL.Query().Get("search"); got != "反转" {
			t.Errorf("search 参数 = %q，想要 %q", got, "反转")
		}
		_, _ = io.WriteString(w, sampleJSON)
	}))
	defer srv.Close()

	c := NewClient(srv.URL)
	qs, err := c.Search(context.Background(), "反转", 10)
	if err != nil {
		t.Fatalf("Search 出错: %v", err)
	}
	if len(qs) != 1 {
		t.Fatalf("返回 %d 条，想要 1 条", len(qs))
	}
	got := qs[0]
	if got.QuestionID != 206 || got.No != "206" || got.Title != "反转链表" {
		t.Errorf("解析结果不对: %+v", got)
	}
	if got.Level != 1 || got.Frequency != 765 {
		t.Errorf("难度/频度不对: %+v", got)
	}

	// 第二次同样的词应该走缓存，不再打到上游
	if _, err := c.Search(context.Background(), "反转", 10); err != nil {
		t.Fatalf("第二次 Search 出错: %v", err)
	}
	if hits != 1 {
		t.Errorf("上游被请求了 %d 次，缓存没生效", hits)
	}
}

func TestSearchRejectsEmptyQuery(t *testing.T) {
	c := NewClient("http://127.0.0.1:1")
	if _, err := c.Search(context.Background(), "   ", 10); !errors.Is(err, ErrInvalid) {
		t.Fatalf("空搜索词应返回 ErrInvalid，得到 %v", err)
	}
}

func TestSearchWrapsUpstreamFailure(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusTooManyRequests)
	}))
	defer srv.Close()

	c := NewClient(srv.URL)
	if _, err := c.Search(context.Background(), "LRU", 10); !errors.Is(err, ErrUnavailable) {
		t.Fatalf("上游 429 应返回 ErrUnavailable，得到 %v", err)
	}
}

func TestSearchRespectsLimit(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.WriteString(w, `{"count":3,"list":[
{"value":3,"leetcode":{"question_id":1,"frontend_question_id":"1","title":"a","level":1}},
{"value":2,"leetcode":{"question_id":2,"frontend_question_id":"2","title":"b","level":2}},
{"value":1,"leetcode":{"question_id":3,"frontend_question_id":"3","title":"c","level":3}}]}`)
	}))
	defer srv.Close()

	c := NewClient(srv.URL)
	qs, err := c.Search(context.Background(), "x", 2)
	if err != nil {
		t.Fatalf("Search 出错: %v", err)
	}
	if len(qs) != 2 {
		t.Fatalf("limit=2 却返回 %d 条", len(qs))
	}
}
