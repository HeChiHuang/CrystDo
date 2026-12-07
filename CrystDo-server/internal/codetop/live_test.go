//go:build live

package codetop

import (
	"context"
	"testing"
)

// 只验证「本机能不能连上 CodeTop」，需要网络，默认不跑：
//
//	go test -tags live -run TestLiveSearch ./internal/codetop/
func TestLiveSearch(t *testing.T) {
	c := NewClient("")
	qs, err := c.Search(context.Background(), "LRU", 5)
	if err != nil {
		t.Fatalf("连不上题源: %v", err)
	}
	if len(qs) == 0 {
		t.Fatal("搜索 LRU 没有结果")
	}
	t.Logf("拿到 %d 条，第一条：%s %s（频度 %d）", len(qs), qs[0].No, qs[0].Title, qs[0].Frequency)
}
