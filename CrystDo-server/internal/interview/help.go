package interview

import (
	"context"
	"fmt"

	"crystdo/server/internal/idgen"
	"crystdo/server/internal/llm"
)

const helpInstruction = `候选人表示这道题不会。请按以下格式输出：
1) 答案：直接给出正确做法，分点说明；
2) 要点：最多 3 条最关键的记忆点；
3) 来源：文档里有的标「文档：<名字>」，文档外的标「补充」；
4) 追问：最后基于讲解提出一个更基础的确认问题，只问一个。
不要评分，不要评价候选人。`

// Help 生成「不会，求解答」的讲解，并把讲解与追问落库（kind = help，score = NULL）。
func (s *Service) Help(ctx context.Context, userID, id string) (*Stream, error) {
	session, messages, err := s.load(ctx, userID, id)
	if err != nil {
		return nil, err
	}
	if session.Status == "finished" {
		return nil, fmt.Errorf("%w: 这场面试已经结束", llm.ErrInvalid)
	}
	questionNo := currentQuestion(messages)

	msgs := []llm.Message{{Role: "system", Content: s.systemPrompt(session, questionNo) + "\n\n" + helpInstruction}}
	for _, m := range messages {
		msgs = append(msgs, llm.Message{Role: m.Role, Content: m.Content})
	}
	msgs = append(msgs, llm.Message{
		Role:    "user",
		Content: "这道题我不会。请先给出答案和要点，再给出参考来源，最后基于讲解问我一个更基础的确认题。",
	})

	return s.stream(ctx, userID, session.ProviderID, msgs, func(ctx context.Context, full string) error {
		return s.store.AppendMessage(ctx, &Message{
			ID:         idgen.New("msg_"),
			SessionID:  session.ID,
			Role:       "assistant",
			Kind:       "help",
			QuestionNo: questionNo,
			Content:    full,
		})
	})
}
