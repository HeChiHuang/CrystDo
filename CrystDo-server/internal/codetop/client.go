// Package codetop 把 CodeTop 的公开接口包成「只读题源」。
//
// 我们只取辨认和排序需要的字段：题号、题名、难度、频度、最近考察时间。
// 题干正文一律不落库、也不转给前端——题目是别人的，卡点才是你的。
package codetop

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"
)

// DefaultBaseURL 是 CodeTop 的公开站点；测试里会用 httptest 替换。
const DefaultBaseURL = "https://codetop.cc"

// Question 是题目在列表里的样子。
type Question struct {
	QuestionID int    `json:"question_id"`
	No         string `json:"leetcode_no"`
	Title      string `json:"title"`
	Level      int    `json:"level"`     // 1 简单 2 中等 3 困难
	Frequency  int    `json:"frequency"` // 面经里出现的次数
	LastSeen   string `json:"last_seen"` // 最近一次被考察的时间
}

var (
	// ErrInvalid 表示请求本身有问题（比如搜索词为空），不该重试。
	ErrInvalid = errors.New("invalid codetop request")
	// ErrUnavailable 表示题源连不上或返回了看不懂的东西，属于外部故障。
	ErrUnavailable = errors.New("codetop unavailable")
)

const (
	defaultTTL    = 10 * time.Minute
	maxQueryRunes = 60
	maxCached     = 50
)

type cacheEntry struct {
	at time.Time
	qs []Question
}

// Client 是一个带短缓存的只读拉取器。
//
// 缓存的意义不是省流量，而是防抖：用户每敲一个字就搜一次，
// 没有缓存的话 CodeTop 那边会收到一串重复请求，限流了难受的是用户。
type Client struct {
	base  string
	http  *http.Client
	ttl   time.Duration
	mu    sync.Mutex
	cache map[string]cacheEntry
}

func NewClient(base string) *Client {
	base = strings.TrimRight(strings.TrimSpace(base), "/")
	if base == "" {
		base = DefaultBaseURL
	}
	return &Client{
		base:  base,
		http:  &http.Client{Timeout: 8 * time.Second},
		ttl:   defaultTTL,
		cache: map[string]cacheEntry{},
	}
}

// Search 按题名搜索，最多返回 limit 条。空搜索词直接拒绝。
func (c *Client) Search(ctx context.Context, query string, limit int) ([]Question, error) {
	query = strings.TrimSpace(query)
	if query == "" {
		return nil, fmt.Errorf("%w: 搜索词不能为空", ErrInvalid)
	}
	if len([]rune(query)) > maxQueryRunes {
		return nil, fmt.Errorf("%w: 搜索词最多 %d 个字", ErrInvalid, maxQueryRunes)
	}
	if limit <= 0 || limit > maxCached {
		limit = 20
	}

	if qs, ok := c.lookup(query); ok {
		return clip(qs, limit), nil
	}

	qs, err := c.fetch(ctx, query)
	if err != nil {
		return nil, err
	}
	c.store(query, qs)
	return clip(qs, limit), nil
}

func (c *Client) lookup(query string) ([]Question, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	entry, ok := c.cache[query]
	if !ok || time.Since(entry.at) > c.ttl {
		return nil, false
	}
	return entry.qs, true
}

func (c *Client) store(query string, qs []Question) {
	if len(qs) > maxCached {
		qs = qs[:maxCached]
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	c.cache[query] = cacheEntry{at: time.Now(), qs: qs}
}

type apiResponse struct {
	Count int      `json:"count"`
	List  []apiRow `json:"list"`
}

type apiRow struct {
	Value    int    `json:"value"`
	Time     string `json:"time"`
	Leetcode struct {
		QuestionID         int    `json:"question_id"`
		FrontendQuestionID string `json:"frontend_question_id"`
		Title              string `json:"title"`
		Level              int    `json:"level"`
	} `json:"leetcode"`
}

func (c *Client) fetch(ctx context.Context, query string) ([]Question, error) {
	endpoint := c.base + "/api/questions/?search=" + url.QueryEscape(query)

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return nil, fmt.Errorf("%w: %v", ErrUnavailable, err)
	}
	req.Header.Set("Accept", "application/json")

	res, err := c.http.Do(req)
	if err != nil {
		return nil, fmt.Errorf("%w: %v", ErrUnavailable, err)
	}
	defer res.Body.Close()

	if res.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("%w: 状态码 %d", ErrUnavailable, res.StatusCode)
	}

	// CodeTop 会返回整段题干 HTML，我们只解出需要的几个字段就丢掉其余部分。
	var payload apiResponse
	if err := json.NewDecoder(io.LimitReader(res.Body, 8<<20)).Decode(&payload); err != nil {
		return nil, fmt.Errorf("%w: 解析响应失败", ErrUnavailable)
	}

	out := make([]Question, 0, len(payload.List))
	for _, row := range payload.List {
		if row.Leetcode.QuestionID <= 0 || row.Leetcode.Title == "" {
			continue
		}
		out = append(out, Question{
			QuestionID: row.Leetcode.QuestionID,
			No:         row.Leetcode.FrontendQuestionID,
			Title:      row.Leetcode.Title,
			Level:      row.Leetcode.Level,
			Frequency:  row.Value,
			LastSeen:   row.Time,
		})
	}
	return out, nil
}

func clip(qs []Question, limit int) []Question {
	if len(qs) > limit {
		return qs[:limit]
	}
	return qs
}
