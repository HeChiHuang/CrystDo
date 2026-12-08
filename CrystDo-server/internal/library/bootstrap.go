package library

import (
	"embed"
	"encoding/json"
	"strings"
)

//go:embed bootstrap_docs.json
var bootstrapFS embed.FS

type presetData struct {
	Sections []Section         `json:"sections"`
	Contents map[string]string `json:"contents"`
}

// PresetRequest 用内置文档构造一次整库替换请求。
// prefix 用来给 id 加用户前缀，避免不同用户的 section/doc id 冲突。
func PresetRequest(baseVersion int64, prefix string) (*ReplaceRequest, error) {
	raw, err := bootstrapFS.ReadFile("bootstrap_docs.json")
	if err != nil {
		return nil, err
	}
	var data presetData
	if err := json.Unmarshal(raw, &data); err != nil {
		return nil, err
	}

	contents := make(map[string]string, len(data.Contents))
	for id, text := range data.Contents {
		contents[prefix+id] = text
	}
	sections := make([]Section, 0, len(data.Sections))
	for _, section := range data.Sections {
		sections = append(sections, Section{
			ID:       prefix + section.ID,
			Title:    section.Title,
			Icon:     section.Icon,
			Children: remapNodes(section.Children, prefix),
		})
	}
	return &ReplaceRequest{
		BaseVersion: baseVersion,
		Sections:    sections,
		Contents:    contents,
	}, nil
}

func remapNodes(nodes []Node, prefix string) []Node {
	out := make([]Node, 0, len(nodes))
	for _, node := range nodes {
		node.ID = prefix + node.ID
		if len(node.Children) > 0 {
			node.Children = remapNodes(node.Children, prefix)
		}
		out = append(out, node)
	}
	return out
}

func BootstrapPrefix(userID string) string {
	clean := strings.ReplaceAll(userID, "-", "")
	if len(clean) > 8 {
		clean = clean[len(clean)-8:]
	}
	return "bs_" + clean + "_"
}
