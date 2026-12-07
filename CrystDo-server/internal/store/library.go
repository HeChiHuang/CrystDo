package store

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"fmt"
	"strings"
	"time"

	"crystdo/server/internal/idgen"
	"crystdo/server/internal/library"
)

// LibraryRepo 是整库的 MySQL 仓储。
type LibraryRepo struct {
	db *sql.DB
}

func NewLibraryRepo(db *sql.DB) *LibraryRepo { return &LibraryRepo{db: db} }

func (r *LibraryRepo) Load(ctx context.Context, userID string) (*library.Snapshot, error) {
	snap := &library.Snapshot{Contents: map[string]string{}, Sections: []library.Section{}}
	if err := r.db.QueryRowContext(ctx, `SELECT library_version FROM users WHERE id = ?`, userID).
		Scan(&snap.LibraryVersion); err != nil {
		return nil, err
	}

	sectionRows, err := r.db.QueryContext(ctx,
		`SELECT id, title, icon FROM sections WHERE user_id = ? AND deleted_at IS NULL ORDER BY sort_order, id`, userID)
	if err != nil {
		return nil, err
	}
	defer sectionRows.Close()

	for sectionRows.Next() {
		var s library.Section
		if err := sectionRows.Scan(&s.ID, &s.Title, &s.Icon); err != nil {
			return nil, err
		}
		snapshot := library.Section{ID: s.ID, Title: s.Title, Icon: s.Icon, Children: []library.Node{}}
		snap.Sections = append(snap.Sections, snapshot)
	}
	if err := sectionRows.Err(); err != nil {
		return nil, err
	}

	type nodeRow struct {
		id        string
		sectionID string
		parentID  sql.NullString
		typ       string
		title     string
		progress  string
		sortOrder int
		createdAt time.Time
		updatedAt time.Time
	}

	rows, err := r.db.QueryContext(ctx,
		`SELECT id, section_id, parent_id, type, title, COALESCE(progress, ''), sort_order, created_at, updated_at
		 FROM nodes WHERE user_id = ? AND deleted_at IS NULL ORDER BY sort_order, id`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var flat []nodeRow
	for rows.Next() {
		var n nodeRow
		if err := rows.Scan(&n.id, &n.sectionID, &n.parentID, &n.typ, &n.title, &n.progress, &n.sortOrder, &n.createdAt, &n.updatedAt); err != nil {
			return nil, err
		}
		flat = append(flat, n)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	tags, err := r.loadTags(ctx, userID)
	if err != nil {
		return nil, err
	}

	byID := make(map[string]*library.Node, len(flat))
	childrenOf := make(map[string][]string, len(flat))
	for _, n := range flat {
		node := &library.Node{
			ID:        n.id,
			Type:      n.typ,
			Title:     n.title,
			Progress:  n.progress,
			Tags:      tags[n.id],
			CreatedAt: n.createdAt.UnixMilli(),
			UpdatedAt: n.updatedAt.UnixMilli(),
		}
		byID[n.id] = node
		// 根节点没有 parent，归属到它所在的分区
		parent := n.sectionID
		if n.parentID.Valid {
			parent = n.parentID.String
		}
		childrenOf[parent] = append(childrenOf[parent], n.id)
	}

	var build func(parent string) []library.Node
	build = func(parent string) []library.Node {
		ids := childrenOf[parent]
		out := make([]library.Node, 0, len(ids))
		for _, id := range ids {
			node := byID[id]
			if node.Type == "folder" {
				node.Children = build(id)
			}
			out = append(out, *node)
		}
		return out
	}

	for i := range snap.Sections {
		snap.Sections[i].Children = build(snap.Sections[i].ID)
	}

	contentRows, err := r.db.QueryContext(ctx,
		`SELECT dc.doc_id, dc.body FROM doc_contents dc
		 JOIN nodes n ON n.id = dc.doc_id
		 WHERE n.user_id = ? AND n.deleted_at IS NULL AND n.type = 'doc'`, userID)
	if err != nil {
		return nil, err
	}
	defer contentRows.Close()

	for contentRows.Next() {
		var docID, body string
		if err := contentRows.Scan(&docID, &body); err != nil {
			return nil, err
		}
		snap.Contents[docID] = body
	}
	return snap, contentRows.Err()
}

func (r *LibraryRepo) loadTags(ctx context.Context, userID string) (map[string][]string, error) {
	rows, err := r.db.QueryContext(ctx,
		`SELECT nt.node_id, t.name FROM node_tags nt
		 JOIN tags t ON t.id = nt.tag_id
		 JOIN nodes n ON n.id = nt.node_id
		 WHERE n.user_id = ? AND n.deleted_at IS NULL
		 ORDER BY t.name`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := map[string][]string{}
	for rows.Next() {
		var nodeID, name string
		if err := rows.Scan(&nodeID, &name); err != nil {
			return nil, err
		}
		out[nodeID] = append(out[nodeID], name)
	}
	return out, rows.Err()
}

// Replace 在一个事务里做整库差分；baseVersion 对不上就返回 ConflictError。
func (r *LibraryRepo) Replace(ctx context.Context, userID string, flat *library.Flattened, baseVersion int64) (int64, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback() }()

	var current int64
	if err := tx.QueryRowContext(ctx, `SELECT library_version FROM users WHERE id = ? FOR UPDATE`, userID).Scan(&current); err != nil {
		return 0, err
	}
	if current != baseVersion {
		return 0, &library.ConflictError{Current: current}
	}

	if err := ensureOwned(ctx, tx, userID, flat); err != nil {
		return 0, err
	}
	if err := replaceSections(ctx, tx, userID, flat.Sections); err != nil {
		return 0, err
	}
	if err := replaceNodes(ctx, tx, userID, flat.Nodes); err != nil {
		return 0, err
	}
	if err := replaceTags(ctx, tx, userID, flat.Nodes); err != nil {
		return 0, err
	}
	if err := replaceContents(ctx, tx, flat.Contents); err != nil {
		return 0, err
	}

	if _, err := tx.ExecContext(ctx, `UPDATE users SET library_version = library_version + 1 WHERE id = ?`, userID); err != nil {
		return 0, err
	}
	if err := tx.Commit(); err != nil {
		return 0, err
	}
	return current + 1, nil
}

func ensureOwned(ctx context.Context, tx *sql.Tx, userID string, flat *library.Flattened) error {
	groups := map[string][]string{
		"sections": sectionIDs(flat),
		"nodes":    nodeIDs(flat),
	}
	for table, ids := range groups {
		if len(ids) == 0 {
			continue
		}
		args := make([]any, 0, len(ids)+1)
		args = append(args, userID)
		for _, id := range ids {
			args = append(args, id)
		}
		var count int
		query := fmt.Sprintf(`SELECT COUNT(*) FROM %s WHERE user_id <> ? AND id IN (%s)`, table, placeholders(len(ids)))
		if err := tx.QueryRowContext(ctx, query, args...).Scan(&count); err != nil {
			return err
		}
		if count > 0 {
			return &library.ValidationError{Message: "id 已被其他用户占用"}
		}
	}
	return nil
}

func replaceSections(ctx context.Context, tx *sql.Tx, userID string, sections []library.FlatSection) error {
	for _, s := range sections {
		_, err := tx.ExecContext(ctx,
			`INSERT INTO sections (id, user_id, title, icon, sort_order, deleted_at)
			 VALUES (?, ?, ?, ?, ?, NULL)
			 ON DUPLICATE KEY UPDATE title = VALUES(title), icon = VALUES(icon), sort_order = VALUES(sort_order), deleted_at = NULL`,
			s.ID, userID, s.Title, s.Icon, s.SortOrder)
		if err != nil {
			return err
		}
	}

	query := `UPDATE sections SET deleted_at = CURRENT_TIMESTAMP(3) WHERE user_id = ? AND deleted_at IS NULL`
	args := []any{userID}
	if ids := sectionIDsRaw(sections); len(ids) > 0 {
		query += fmt.Sprintf(` AND id NOT IN (%s)`, placeholders(len(ids)))
		for _, id := range ids {
			args = append(args, id)
		}
	}
	_, err := tx.ExecContext(ctx, query, args...)
	return err
}

func replaceNodes(ctx context.Context, tx *sql.Tx, userID string, nodes []library.FlatNode) error {
	for _, n := range nodes {
		createdAt := time.Now()
		if n.CreatedAt > 0 {
			createdAt = time.UnixMilli(n.CreatedAt)
		}
		_, err := tx.ExecContext(ctx,
			`INSERT INTO nodes (id, user_id, section_id, parent_id, type, title, sort_order, progress, created_at, deleted_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
			 ON DUPLICATE KEY UPDATE section_id = VALUES(section_id), parent_id = VALUES(parent_id),
			   type = VALUES(type), title = VALUES(title), sort_order = VALUES(sort_order),
			   progress = VALUES(progress), deleted_at = NULL, version = version + 1`,
			n.ID, userID, n.SectionID, n.ParentID, n.Type, n.Title, n.SortOrder, n.Progress, createdAt)
		if err != nil {
			return err
		}
	}

	query := `UPDATE nodes SET deleted_at = CURRENT_TIMESTAMP(3) WHERE user_id = ? AND deleted_at IS NULL`
	args := []any{userID}
	if ids := nodeIDsRaw(nodes); len(ids) > 0 {
		query += fmt.Sprintf(` AND id NOT IN (%s)`, placeholders(len(ids)))
		for _, id := range ids {
			args = append(args, id)
		}
	}
	_, err := tx.ExecContext(ctx, query, args...)
	return err
}

func replaceTags(ctx context.Context, tx *sql.Tx, userID string, nodes []library.FlatNode) error {
	if _, err := tx.ExecContext(ctx,
		`DELETE nt FROM node_tags nt JOIN nodes n ON n.id = nt.node_id WHERE n.user_id = ?`, userID); err != nil {
		return err
	}

	known := map[string]string{}
	rows, err := tx.QueryContext(ctx, `SELECT id, name FROM tags WHERE user_id = ?`, userID)
	if err != nil {
		return err
	}
	for rows.Next() {
		var id, name string
		if err := rows.Scan(&id, &name); err != nil {
			rows.Close()
			return err
		}
		known[name] = id
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}

	for _, n := range nodes {
		if n.Type != "doc" {
			continue
		}
		for _, name := range n.Tags {
			tagID, ok := known[name]
			if !ok {
				tagID = idgen.New("tag_")
				if _, err := tx.ExecContext(ctx,
					`INSERT INTO tags (id, user_id, name) VALUES (?, ?, ?)
					 ON DUPLICATE KEY UPDATE name = name`, tagID, userID, name); err != nil {
					return err
				}
				if err := tx.QueryRowContext(ctx,
					`SELECT id FROM tags WHERE user_id = ? AND name = ?`, userID, name).Scan(&tagID); err != nil {
					return err
				}
				known[name] = tagID
			}
			if _, err := tx.ExecContext(ctx,
				`INSERT IGNORE INTO node_tags (node_id, tag_id) VALUES (?, ?)`, n.ID, tagID); err != nil {
				return err
			}
		}
	}
	return nil
}

func replaceContents(ctx context.Context, tx *sql.Tx, contents map[string]string) error {
	for docID, body := range contents {
		sum := sha256.Sum256([]byte(body))
		if _, err := tx.ExecContext(ctx,
			`INSERT INTO doc_contents (doc_id, body, body_hash) VALUES (?, ?, ?)
			 ON DUPLICATE KEY UPDATE body = VALUES(body), body_hash = VALUES(body_hash), version = version + 1`,
			docID, body, sum[:]); err != nil {
			return err
		}
	}
	return nil
}

func sectionIDs(flat *library.Flattened) []string {
	ids := make([]string, 0, len(flat.Sections))
	for _, s := range flat.Sections {
		ids = append(ids, s.ID)
	}
	return ids
}

func nodeIDs(flat *library.Flattened) []string {
	ids := make([]string, 0, len(flat.Nodes))
	for _, n := range flat.Nodes {
		ids = append(ids, n.ID)
	}
	return ids
}

func sectionIDsRaw(sections []library.FlatSection) []string {
	ids := make([]string, 0, len(sections))
	for _, s := range sections {
		ids = append(ids, s.ID)
	}
	return ids
}

func nodeIDsRaw(nodes []library.FlatNode) []string {
	ids := make([]string, 0, len(nodes))
	for _, n := range nodes {
		ids = append(ids, n.ID)
	}
	return ids
}

func placeholders(n int) string {
	if n <= 0 {
		return ""
	}
	return strings.TrimSuffix(strings.Repeat("?,", n), ",")
}
