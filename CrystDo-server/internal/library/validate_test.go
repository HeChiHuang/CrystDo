package library

import (
	"strings"
	"testing"
)

func validTree() *ReplaceRequest {
	return &ReplaceRequest{
		BaseVersion: 1,
		Sections: []Section{
			{
				ID: "s_algo", Title: "算法", Icon: "🧮",
				Children: []Node{
					{
						ID: "f_dp", Type: "folder", Title: "动态规划",
						Children: []Node{
							{ID: "d_backpack", Type: "doc", Title: "01 背包", Tags: []string{"DP"}, Progress: "mastered", CreatedAt: 1796000000000},
						},
					},
				},
			},
		},
		Contents: map[string]string{"d_backpack": "# 01 背包"},
	}
}

func TestValidateAndFlattenOK(t *testing.T) {
	flat, err := ValidateAndFlatten(validTree())
	if err != nil {
		t.Fatalf("校验失败: %v", err)
	}
	if len(flat.Sections) != 1 || len(flat.Nodes) != 2 {
		t.Fatalf("拍平结果不对: %+v", flat)
	}
	if flat.Nodes[0].ID != "d_backpack" || flat.Nodes[0].ParentID == nil || *flat.Nodes[0].ParentID != "f_dp" {
		t.Fatalf("父节点没拍对: %+v", flat.Nodes[0])
	}
	if flat.Contents["d_backpack"] != "# 01 背包" {
		t.Fatalf("正文丢了")
	}
}

func TestValidateRejectsBadInput(t *testing.T) {
	cases := []struct {
		name string
		edit func(*ReplaceRequest)
		want string
	}{
		{"空标题", func(r *ReplaceRequest) { r.Sections[0].Title = "  " }, "分区标题"},
		{"重复 id", func(r *ReplaceRequest) { r.Sections[0].Children[0].ID = "d_backpack" }, "id 重复"},
		{"非法类型", func(r *ReplaceRequest) { r.Sections[0].Children[0].Type = "page" }, "folder/doc"},
		{"文档带子节点", func(r *ReplaceRequest) {
			r.Sections[0].Children[0].Children[0].Children = []Node{{ID: "x", Type: "doc", Title: "x"}}
		}, "文档不能有子节点"},
		{"未知正文", func(r *ReplaceRequest) { r.Contents["d_ghost"] = "x" }, "不在树里"},
		{"非法 progress", func(r *ReplaceRequest) { r.Sections[0].Children[0].Children[0].Progress = "done" }, "progress"},
		{"目录带标签", func(r *ReplaceRequest) { r.Sections[0].Children[0].Tags = []string{"x"} }, "目录不能带标签"},
		{"正文超限", func(r *ReplaceRequest) {
			r.Contents["d_backpack"] = strings.Repeat("a", maxDocBody+1)
		}, "超过 1MB"},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			req := validTree()
			tc.edit(req)
			_, err := ValidateAndFlatten(req)
			if err == nil {
				t.Fatalf("应该报错")
			}
			var v *ValidationError
			if !asValidation(err, &v) {
				t.Fatalf("应该是 ValidationError, got %T", err)
			}
			if !strings.Contains(v.Message, tc.want) {
				t.Fatalf("错误信息 %q 不包含 %q", v.Message, tc.want)
			}
		})
	}
}

func TestFlattenKeepsOrder(t *testing.T) {
	req := &ReplaceRequest{
		BaseVersion: 1,
		Sections: []Section{
			{ID: "s1", Title: "一", Icon: "1", Children: []Node{
				{ID: "a", Type: "doc", Title: "A"},
				{ID: "b", Type: "doc", Title: "B"},
				{ID: "c", Type: "doc", Title: "C"},
			}},
			{ID: "s2", Title: "二", Icon: "2"},
		},
		Contents: map[string]string{},
	}
	flat, err := ValidateAndFlatten(req)
	if err != nil {
		t.Fatal(err)
	}
	orders := map[string]int{}
	for _, n := range flat.Nodes {
		orders[n.ID] = n.SortOrder
	}
	if orders["a"] != 0 || orders["b"] != 1 || orders["c"] != 2 {
		t.Fatalf("顺序不对: %v", orders)
	}
	if flat.Sections[1].SortOrder != 1 {
		t.Fatalf("分区顺序不对")
	}
}

func asValidation(err error, target **ValidationError) bool {
	v, ok := err.(*ValidationError)
	if ok {
		*target = v
	}
	return ok
}
