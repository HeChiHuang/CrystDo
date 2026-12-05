package llm

import (
	"errors"
	"fmt"
	"net/url"
	"strings"
	"time"
)

var (
	ErrNotFound  = errors.New("provider not found")
	ErrInvalid   = errors.New("invalid provider")
	ErrNoDefault = errors.New("no provider configured")
	ErrUpstream  = errors.New("upstream error")
)

// Provider 是 llm_providers 表的一行（含密文，不直接出接口）。
type Provider struct {
	ID        string
	UserID    string
	Name      string
	BaseURL   string
	Model     string
	APIKeyEnc []byte
	KeyHint   string
	IsDefault bool
	CreatedAt time.Time
	UpdatedAt time.Time
}

// ProviderView 是给客户端的视图：永远不含明文 key。
type ProviderView struct {
	ID        string    `json:"id"`
	Name      string    `json:"name"`
	BaseURL   string    `json:"base_url"`
	Model     string    `json:"model"`
	KeyHint   string    `json:"key_hint"`
	IsDefault bool      `json:"is_default"`
	UpdatedAt time.Time `json:"updated_at"`
}

// ProviderInput 是创建/更新时的入参；更新时 APIKey 为空表示保持原值。
type ProviderInput struct {
	Name      string
	BaseURL   string
	Model     string
	APIKey    string
	IsDefault bool
}

// Normalize 校验并规范化入参。
func (in *ProviderInput) Normalize(requireKey bool) error {
	in.Name = strings.TrimSpace(in.Name)
	in.BaseURL = strings.TrimSpace(in.BaseURL)
	in.Model = strings.TrimSpace(in.Model)
	in.APIKey = strings.TrimSpace(in.APIKey)

	if in.Name == "" || len(in.Name) > 64 {
		return fmt.Errorf("%w: 名称必须是 1～64 个字符", ErrInvalid)
	}
	if in.Model == "" || len(in.Model) > 128 {
		return fmt.Errorf("%w: 模型名必须是 1～128 个字符", ErrInvalid)
	}

	u, err := url.Parse(in.BaseURL)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
		return fmt.Errorf("%w: base_url 必须是 http(s) 地址", ErrInvalid)
	}
	in.BaseURL = strings.TrimRight(u.String(), "/")

	if requireKey && in.APIKey == "" {
		return fmt.Errorf("%w: 首次创建必须提供 api_key", ErrInvalid)
	}
	if in.APIKey != "" && (len(in.APIKey) < 8 || len(in.APIKey) > 512) {
		return fmt.Errorf("%w: api_key 长度必须在 8～512 之间", ErrInvalid)
	}
	return nil
}

// Hint 生成 "sk-…abcd" 这种掩码；只在服务端算一次，列表直接读库里那一列。
func Hint(apiKey string) string {
	if len(apiKey) <= 8 {
		return "••••"
	}
	return apiKey[:3] + "…" + apiKey[len(apiKey)-4:]
}

// Message 是 OpenAI 兼容的聊天消息。
type Message struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

// ChatRequest 是调用模型时的参数。
type ChatRequest struct {
	ProviderID  string
	Messages    []Message
	Temperature *float64
	MaxTokens   *int
	JSONMode    bool
}

// ChatResult 是模型返回。
type ChatResult struct {
	Content          string `json:"content"`
	Model            string `json:"model"`
	PromptTokens     int    `json:"prompt_tokens"`
	CompletionTokens int    `json:"completion_tokens"`
}
