package llm

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
)

// diagramSystemPrompt 是生成架构图的指令。
// 改这里 = 改所有客户端生成出来的图；硬规则都是为了能过 archify 的校验。
const diagramSystemPrompt = `你是架构图生成器。只输出一个 JSON 对象，不要 Markdown 代码块、不要解释。

输出必须符合 archify 的 architecture schema：
{
  "schema_version": 1,
  "diagram_type": "architecture",
  "meta": { "title": "string", "output": "diagram.html", "locale": "zh-CN", "quality_profile": "showcase" },
  "layout": { "mode": "grid", "cols": 4 },
  "components": [ { "id": "string", "type": "string", "label": "string", "sublabel": "string", "tag": "string", "row": 0, "col": 0 } ],
  "connections": [ { "id": "string", "from": "string", "to": "string", "variant": "string" } ],
  "boundaries": [ { "kind": "region", "label": "string", "wraps": ["id"] } ],
  "cards": [ { "dot": "cyan", "title": "string", "items": ["string"] } ]
}

硬规则：
1. components 6～12 个；type 只能是 frontend / backend / database / cloud / security / messagebus / external。
2. id 只能由字母开头，可含字母数字下划线短横线；connections 的 from/to 必须是已存在的 id。
3. 用 row/col 网格布局（cols=4）：col 从 0 开始，只能是 0/1/2/3；row 从 0 开始，任意非负整数。主调用链放在同一行、从左到右；上游在左、下游在右；不要留空行空列。
4. connections 的 variant 只能是 default / emphasis / security / dashed；不要自环；不要给连线加 label（说明写进 cards）。
5. boundary 最多 1 个；只有确实要表达"同一区域/安全组"时才加。
6. cards 最多 3 张；dot 只能是 cyan / emerald / violet / amber / rose / orange / slate。
7. label ≤ 12 字，sublabel ≤ 16 字；中文为主，技术名词保留英文。
8. 只画文档里明确出现的系统、组件、依赖；不确定就少画，不要编造。
9. 不要有孤立节点（除非它是 external）。
10. 需要连线的两个组件尽量放在同一行或同一列（row 相同或 col 相同），不要制造需要绕路的交叉连线。
11. 带文字的连线，两端组件之间至少隔开两列（col 差 ≥ 2），否则标签放不下。
12. 不要输出 boundaries 字段（本次不需要边界框），需要说明分组就写进 cards。

如果用户给了"上一次的图"和"修改意见"：只改意见涉及的部分，其余组件、连线、布局尽量原样保留。`

// GenerateDiagram 让模型把文档转成 archify candidate；解析失败会带着错误回问一次。
func (s *Service) GenerateDiagram(ctx context.Context, userID, title, content, feedback string, previous json.RawMessage) (json.RawMessage, error) {
	if strings.TrimSpace(content) == "" {
		return nil, fmt.Errorf("%w: 文档内容为空", ErrInvalid)
	}
	if len(content) > 20000 {
		content = content[:20000]
	}
	if len(previous) > 12000 {
		previous = previous[:12000]
	}

	var user strings.Builder
	fmt.Fprintf(&user, "文档标题：%s\n\n文档正文：\n%s\n", title, truncateRunes(content, 8000))
	if len(previous) > 0 {
		fmt.Fprintf(&user, "\n上一次生成的图（JSON）：\n%s\n", previous)
	}
	if strings.TrimSpace(feedback) != "" {
		fmt.Fprintf(&user, "\n修改意见：%s\n", feedback)
	}

	temperature := 0.2
	maxTokens := 4096
	messages := []Message{
		{Role: "system", Content: diagramSystemPrompt},
		{Role: "user", Content: user.String()},
	}

	res, err := s.Chat(ctx, userID, ChatRequest{
		Messages:    messages,
		Temperature: &temperature,
		MaxTokens:   &maxTokens,
		JSONMode:    true,
	})
	if err != nil {
		return nil, err
	}

	spec, parseErr := parseCandidate(res.Content)
	if parseErr == nil {
		return spec, nil
	}

	// 一次修复重试：把模型的输出和错误一起回喂
	messages = append(messages,
		Message{Role: "assistant", Content: res.Content},
		Message{Role: "user", Content: "上面的输出不符合要求：" + parseErr.Error() + "。请只输出修正后的完整 JSON，不要解释。"},
	)
	res2, err := s.Chat(ctx, userID, ChatRequest{
		Messages:    messages,
		Temperature: &temperature,
		MaxTokens:   &maxTokens,
		JSONMode:    true,
	})
	if err != nil {
		return nil, err
	}
	return parseCandidate(res2.Content)
}

// parseCandidate 去掉代码块围栏并做最小结构校验。
func parseCandidate(raw string) (json.RawMessage, error) {
	text := strings.TrimSpace(raw)
	text = strings.TrimPrefix(text, "```json")
	text = strings.TrimPrefix(text, "```")
	text = strings.TrimSuffix(text, "```")
	text = strings.TrimSpace(text)

	var spec map[string]any
	if err := json.Unmarshal([]byte(text), &spec); err != nil {
		return nil, fmt.Errorf("不是合法 JSON: %v", err)
	}
	if spec["schema_version"] != float64(1) {
		return nil, errors.New("schema_version 必须是 1")
	}
	if spec["diagram_type"] != "architecture" {
		return nil, errors.New("diagram_type 必须是 architecture")
	}
	components, ok := spec["components"].([]any)
	if !ok || len(components) == 0 {
		return nil, errors.New("components 不能为空")
	}
	if len(components) < 3 {
		return nil, fmt.Errorf("组件太少（%d 个），至少 3 个", len(components))
	}

	normalized, err := json.Marshal(spec)
	if err != nil {
		return nil, err
	}
	return normalized, nil
}

func truncateRunes(s string, max int) string {
	runes := []rune(s)
	if len(runes) <= max {
		return s
	}
	return string(runes[:max])
}
