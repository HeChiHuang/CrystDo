package library

// Section 是左侧分区，树的第一层。
type Section struct {
	ID       string `json:"id"`
	Title    string `json:"title"`
	Icon     string `json:"icon"`
	Children []Node `json:"children"`
}

// Node 是树上的节点：folder（目录）或 doc（文档）。
type Node struct {
	ID        string   `json:"id"`
	Type      string   `json:"type"`
	Title     string   `json:"title"`
	Tags      []string `json:"tags,omitempty"`
	Progress  string   `json:"progress,omitempty"`
	CreatedAt int64    `json:"createdAt,omitempty"`
	UpdatedAt int64    `json:"updatedAt,omitempty"`
	Children  []Node   `json:"children"`
}

// Snapshot 是 GET /library 的响应。
type Snapshot struct {
	LibraryVersion int64             `json:"library_version"`
	Sections       []Section         `json:"sections"`
	Contents       map[string]string `json:"contents"`
}

// ReplaceRequest 是 PUT /library 的请求体。
type ReplaceRequest struct {
	BaseVersion int64             `json:"base_version"`
	Sections    []Section         `json:"sections"`
	Contents    map[string]string `json:"contents"`
}

// FlatSection / FlatNode 是拍平后的行，直接对应数据库。
type FlatSection struct {
	ID        string
	Title     string
	Icon      string
	SortOrder int
}

type FlatNode struct {
	ID        string
	SectionID string
	ParentID  *string
	Type      string
	Title     string
	Progress  *string
	Tags      []string
	SortOrder int
	CreatedAt int64
	UpdatedAt int64
}

// Flattened 是校验通过、可以写库的整库。
type Flattened struct {
	Sections []FlatSection
	Nodes    []FlatNode
	Contents map[string]string
}

// ConflictError 表示 base_version 和服务端当前版本不一致。
type ConflictError struct {
	Current int64
}

func (e *ConflictError) Error() string { return "library version conflict" }

// ValidationError 表示客户端传了不可接受的库。
type ValidationError struct {
	Message string
}

func (e *ValidationError) Error() string { return e.Message }
