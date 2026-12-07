package library

import (
	"fmt"
	"regexp"
	"strings"
)

const (
	maxSections   = 100
	maxNodes      = 2000
	maxDepth      = 8
	maxTitleRunes = 255
	maxTags       = 20
	maxTagRunes   = 64
	maxDocBody    = 1 << 20  // 1 MB
	maxTotalBody  = 32 << 20 // 32 MB
)

var idPattern = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$`)

var progressValues = map[string]bool{"": true, "unread": true, "reading": true, "mastered": true}

// ValidateAndFlatten 校验整库并拍平成数据库行。
func ValidateAndFlatten(req *ReplaceRequest) (*Flattened, error) {
	if len(req.Sections) > maxSections {
		return nil, invalid("分区太多（%d 个，上限 %d）", len(req.Sections), maxSections)
	}

	out := &Flattened{
		Sections: make([]FlatSection, 0, len(req.Sections)),
		Contents: make(map[string]string, len(req.Contents)),
	}
	seen := make(map[string]bool)
	docIDs := make(map[string]bool)
	total := 0

	for i, section := range req.Sections {
		if !idPattern.MatchString(section.ID) {
			return nil, invalid("分区 id 不合法：%q", section.ID)
		}
		if seen[section.ID] {
			return nil, invalid("id 重复：%s", section.ID)
		}
		seen[section.ID] = true

		title := strings.TrimSpace(section.Title)
		if title == "" || len([]rune(title)) > 128 {
			return nil, invalid("分区标题必须 1～128 字：%s", section.ID)
		}
		if len([]rune(section.Icon)) > 16 {
			return nil, invalid("分区图标太长：%s", section.ID)
		}

		out.Sections = append(out.Sections, FlatSection{
			ID:        section.ID,
			Title:     title,
			Icon:      section.Icon,
			SortOrder: i,
		})

		if err := flattenNodes(section.ID, nil, section.Children, 1, seen, docIDs, out, &total); err != nil {
			return nil, err
		}
	}

	// 正文：key 必须是树里存在的文档
	totalBytes := 0
	for docID, body := range req.Contents {
		if !docIDs[docID] {
			return nil, invalid("正文对应的文档不在树里：%s", docID)
		}
		if len(body) > maxDocBody {
			return nil, invalid("文档正文超过 1MB：%s", docID)
		}
		totalBytes += len(body)
		if totalBytes > maxTotalBody {
			return nil, invalid("整库正文超过 32MB")
		}
		out.Contents[docID] = body
	}

	return out, nil
}

func flattenNodes(sectionID string, parentID *string, nodes []Node, depth int, seen, docIDs map[string]bool, out *Flattened, total *int) error {
	if depth > maxDepth {
		return invalid("目录层级超过 %d 层", maxDepth)
	}
	for i, node := range nodes {
		if !idPattern.MatchString(node.ID) {
			return invalid("节点 id 不合法：%q", node.ID)
		}
		if seen[node.ID] {
			return invalid("id 重复：%s", node.ID)
		}
		seen[node.ID] = true
		*total++
		if *total > maxNodes {
			return invalid("节点太多（上限 %d）", maxNodes)
		}

		title := strings.TrimSpace(node.Title)
		if title == "" || len([]rune(title)) > maxTitleRunes {
			return invalid("节点标题必须 1～255 字：%s", node.ID)
		}

		switch node.Type {
		case "folder":
			if len(node.Tags) > 0 {
				return invalid("目录不能带标签：%s", node.ID)
			}
			if err := flattenNodes(sectionID, &node.ID, node.Children, depth+1, seen, docIDs, out, total); err != nil {
				return err
			}
			out.Nodes = append(out.Nodes, FlatNode{
				ID:        node.ID,
				SectionID: sectionID,
				ParentID:  parentID,
				Type:      "folder",
				Title:     title,
				SortOrder: i,
				CreatedAt: node.CreatedAt,
				UpdatedAt: node.UpdatedAt,
			})
		case "doc":
			if len(node.Children) > 0 {
				return invalid("文档不能有子节点：%s", node.ID)
			}
			if !progressValues[node.Progress] {
				return invalid("progress 取值不合法：%s", node.Progress)
			}
			if len(node.Tags) > maxTags {
				return invalid("标签太多（上限 %d）：%s", maxTags, node.ID)
			}
			tags := make([]string, 0, len(node.Tags))
			for _, tag := range node.Tags {
				tag = strings.TrimSpace(tag)
				if tag == "" || len([]rune(tag)) > maxTagRunes {
					return invalid("标签必须 1～64 字：%s", node.ID)
				}
				tags = append(tags, tag)
			}
			docIDs[node.ID] = true
			var progress *string
			if node.Progress != "" {
				p := node.Progress
				progress = &p
			}
			out.Nodes = append(out.Nodes, FlatNode{
				ID:        node.ID,
				SectionID: sectionID,
				ParentID:  parentID,
				Type:      "doc",
				Title:     title,
				Progress:  progress,
				Tags:      tags,
				SortOrder: i,
				CreatedAt: node.CreatedAt,
				UpdatedAt: node.UpdatedAt,
			})
		default:
			return invalid("节点类型只能是 folder/doc：%s", node.ID)
		}
	}
	return nil
}

func invalid(format string, args ...any) error {
	return &ValidationError{Message: fmt.Sprintf(format, args...)}
}
