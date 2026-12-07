package interview

import (
	"encoding/json"
	"regexp"
	"strconv"
)

var (
	totalScoreRe = regexp.MustCompile(`总分[:：]\s*(\d{1,3})`)
	dimScoreRe   = regexp.MustCompile(`(基础|深度|表达|取舍)[^\d]{0,10}(\d{1,2})`)
)

// buildReportData 从报告正文里抽出可编辑字段；抽不到的留空，交给用户补。
func buildReportData(markdown string) map[string]any {
	scores := map[string]any{"基础": nil, "深度": nil, "表达": nil, "取舍": nil}
	for _, match := range dimScoreRe.FindAllStringSubmatch(markdown, -1) {
		if value, err := strconv.Atoi(match[2]); err == nil && value >= 1 && value <= 10 {
			scores[match[1]] = value
		}
	}
	total := any(nil)
	if match := totalScoreRe.FindStringSubmatch(markdown); len(match) == 2 {
		if value, err := strconv.Atoi(match[1]); err == nil {
			total = value
		}
	}
	return map[string]any{
		"total_score":   total,
		"scores":        scores,
		"did_well":      []string{},
		"to_fix":        []string{},
		"review_points": []string{},
		"body":          "",
		"stage":         "原料",
	}
}

func reportDataJSON(markdown string) string {
	data, err := json.Marshal(buildReportData(markdown))
	if err != nil {
		return "null"
	}
	return string(data)
}
