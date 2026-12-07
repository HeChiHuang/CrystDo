package llm

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"strings"
	"time"
)

// ProviderStore 是 llm_providers 表的仓储接口。
type ProviderStore interface {
	List(ctx context.Context, userID string) ([]Provider, error)
	Get(ctx context.Context, userID, id string) (*Provider, error)
	GetDefault(ctx context.Context, userID string) (*Provider, error)
	Create(ctx context.Context, p *Provider) error
	Update(ctx context.Context, p *Provider) error
	Delete(ctx context.Context, userID, id string) error
}

// Service 负责加密、掩码、默认 provider 和调用模型。
type Service struct {
	store  ProviderStore
	cipher *Cipher
	client *Client
	now    func() time.Time
}

func NewService(store ProviderStore, cipher *Cipher, client *Client) *Service {
	return &Service{store: store, cipher: cipher, client: client, now: time.Now}
}

func (s *Service) List(ctx context.Context, userID string) ([]ProviderView, error) {
	items, err := s.store.List(ctx, userID)
	if err != nil {
		return nil, err
	}
	views := make([]ProviderView, 0, len(items))
	for _, p := range items {
		views = append(views, toView(p))
	}
	return views, nil
}

func (s *Service) Create(ctx context.Context, userID string, in ProviderInput) (*ProviderView, error) {
	if err := in.Normalize(true); err != nil {
		return nil, err
	}
	enc, err := s.cipher.Encrypt(in.APIKey)
	if err != nil {
		return nil, err
	}
	now := s.now().UTC()
	p := &Provider{
		ID:        newID("llm_"),
		UserID:    userID,
		Name:      in.Name,
		BaseURL:   in.BaseURL,
		Model:     in.Model,
		APIKeyEnc: enc,
		KeyHint:   Hint(in.APIKey),
		IsDefault: in.IsDefault,
		CreatedAt: now,
		UpdatedAt: now,
	}
	if err := s.store.Create(ctx, p); err != nil {
		return nil, err
	}
	view := toView(*p)
	return &view, nil
}

// Update 的 APIKey 为空时保持原 key 不变。
func (s *Service) Update(ctx context.Context, userID, id string, in ProviderInput) (*ProviderView, error) {
	if err := in.Normalize(false); err != nil {
		return nil, err
	}
	p, err := s.store.Get(ctx, userID, id)
	if err != nil {
		return nil, err
	}
	p.Name = in.Name
	p.BaseURL = in.BaseURL
	p.Model = in.Model
	p.IsDefault = in.IsDefault
	p.UpdatedAt = s.now().UTC()

	if in.APIKey != "" {
		enc, err := s.cipher.Encrypt(in.APIKey)
		if err != nil {
			return nil, err
		}
		p.APIKeyEnc = enc
		p.KeyHint = Hint(in.APIKey)
	}
	if err := s.store.Update(ctx, p); err != nil {
		return nil, err
	}
	view := toView(*p)
	return &view, nil
}

func (s *Service) Delete(ctx context.Context, userID, id string) error {
	return s.store.Delete(ctx, userID, id)
}

// Test 解密 key 后发一次最小请求，验证 base_url / model / key。
func (s *Service) Test(ctx context.Context, userID, id string) (*ChatResult, error) {
	p, err := s.store.Get(ctx, userID, id)
	if err != nil {
		return nil, err
	}
	key, err := s.cipher.Decrypt(p.APIKeyEnc)
	if err != nil {
		return nil, err
	}
	return s.client.Ping(ctx, p.BaseURL, key, p.Model)
}

// Chat 用指定 provider（为空则用默认）调模型。
func (s *Service) Chat(ctx context.Context, userID string, req ChatRequest) (*ChatResult, error) {
	p, key, err := s.providerKey(ctx, userID, req.ProviderID)
	if err != nil {
		return nil, err
	}
	if err := normalizeMessages(req.Messages); err != nil {
		return nil, err
	}
	if req.MaxTokens == nil {
		def := 2048
		req.MaxTokens = &def
	} else if *req.MaxTokens <= 0 || *req.MaxTokens > 8192 {
		return nil, fmt.Errorf("%w: max_tokens 必须在 1～8192 之间", ErrInvalid)
	}
	return s.client.Chat(ctx, p.BaseURL, key, p.Model, req)
}

// StreamChat 和 Chat 一样，只是返回流。
func (s *Service) StreamChat(ctx context.Context, userID string, req ChatRequest) (*ChatStream, error) {
	p, key, err := s.providerKey(ctx, userID, req.ProviderID)
	if err != nil {
		return nil, err
	}
	if err := normalizeMessages(req.Messages); err != nil {
		return nil, err
	}
	if req.MaxTokens == nil {
		def := 2048
		req.MaxTokens = &def
	} else if *req.MaxTokens <= 0 || *req.MaxTokens > 8192 {
		return nil, fmt.Errorf("%w: max_tokens 必须在 1～8192 之间", ErrInvalid)
	}
	return s.client.ChatStream(ctx, p.BaseURL, key, p.Model, req)
}

func (s *Service) providerKey(ctx context.Context, userID, providerID string) (*Provider, string, error) {
	var (
		p   *Provider
		err error
	)
	if strings.TrimSpace(providerID) == "" {
		p, err = s.store.GetDefault(ctx, userID)
		if errors.Is(err, ErrNotFound) {
			return nil, "", ErrNoDefault
		}
	} else {
		p, err = s.store.Get(ctx, userID, providerID)
	}
	if err != nil {
		return nil, "", err
	}
	key, err := s.cipher.Decrypt(p.APIKeyEnc)
	if err != nil {
		return nil, "", err
	}
	return p, key, nil
}

func normalizeMessages(messages []Message) error {
	if len(messages) == 0 {
		return fmt.Errorf("%w: messages 不能为空", ErrInvalid)
	}
	for i := range messages {
		messages[i].Role = strings.TrimSpace(messages[i].Role)
		if messages[i].Role == "" {
			messages[i].Role = "user"
		}
		if messages[i].Content == "" {
			return fmt.Errorf("%w: 第 %d 条消息内容为空", ErrInvalid, i+1)
		}
	}
	return nil
}

func toView(p Provider) ProviderView {
	return ProviderView{
		ID:        p.ID,
		Name:      p.Name,
		BaseURL:   p.BaseURL,
		Model:     p.Model,
		KeyHint:   p.KeyHint,
		IsDefault: p.IsDefault,
		UpdatedAt: p.UpdatedAt,
	}
}

func newID(prefix string) string {
	b := make([]byte, 10)
	if _, err := rand.Read(b); err != nil {
		return prefix + "fallback"
	}
	return prefix + hex.EncodeToString(b)
}
