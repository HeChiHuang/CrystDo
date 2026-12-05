package auth

import (
	"sync"
	"time"
)

type limiterEntry struct {
	failures int
	resetAt  time.Time
}

// Limiter 是进程内的固定窗口失败计数器：单实例够用，多实例要换 Redis/数据库。
type Limiter struct {
	mu      sync.Mutex
	entries map[string]*limiterEntry
	max     int
	window  time.Duration
	now     func() time.Time
}

func NewLimiter(max int, window time.Duration) *Limiter {
	return &Limiter{
		entries: make(map[string]*limiterEntry),
		max:     max,
		window:  window,
		now:     time.Now,
	}
}

// Allow 返回 false 表示该 key 已被锁定。
func (l *Limiter) Allow(key string) bool {
	l.mu.Lock()
	defer l.mu.Unlock()

	e, ok := l.entries[key]
	if !ok {
		return true
	}
	now := l.now()
	if now.After(e.resetAt) {
		delete(l.entries, key)
		return true
	}
	return e.failures < l.max
}

// Fail 记一次失败；窗口从第一次失败开始计时。
func (l *Limiter) Fail(key string) {
	l.mu.Lock()
	defer l.mu.Unlock()

	now := l.now()
	e, ok := l.entries[key]
	if !ok || now.After(e.resetAt) {
		l.entries[key] = &limiterEntry{failures: 1, resetAt: now.Add(l.window)}
		return
	}
	e.failures++
}

// Reset 在登录成功后清掉计数。
func (l *Limiter) Reset(key string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	delete(l.entries, key)
}

// GC 清理过期条目，由调用方定期触发即可。
func (l *Limiter) GC() {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := l.now()
	for k, e := range l.entries {
		if now.After(e.resetAt) {
			delete(l.entries, k)
		}
	}
}
