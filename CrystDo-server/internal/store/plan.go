package store

import (
	"context"
	"database/sql"
	"errors"

	"crystdo/server/internal/plan"
)

type PlanRepo struct {
	db *sql.DB
}

func NewPlanRepo(db *sql.DB) *PlanRepo { return &PlanRepo{db: db} }

const planColumns = `id, DATE_FORMAT(plan_date, '%Y-%m-%d'), title, doc_id, duration_min, done, sort_order, created_at`

func scanPlan(row interface{ Scan(...any) error }) (*plan.Item, error) {
	var (
		item    plan.Item
		docID   sql.NullString
		dur     sql.NullInt64
		done    int
	)
	if err := row.Scan(&item.ID, &item.PlanDate, &item.Title, &docID, &dur, &done, &item.SortOrder, &item.CreatedAt); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, plan.ErrNotFound
		}
		return nil, err
	}
	if docID.Valid {
		item.DocID = &docID.String
	}
	if dur.Valid {
		v := int(dur.Int64)
		item.DurationMin = &v
	}
	item.Done = done == 1
	return &item, nil
}

func (r *PlanRepo) List(ctx context.Context, userID, date string) ([]plan.Item, error) {
	rows, err := r.db.QueryContext(ctx,
		`SELECT `+planColumns+` FROM plan_items WHERE user_id = ? AND plan_date = ? ORDER BY sort_order, created_at`,
		userID, date)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []plan.Item{}
	for rows.Next() {
		item, err := scanPlan(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *item)
	}
	return out, rows.Err()
}

func (r *PlanRepo) Get(ctx context.Context, userID, id string) (*plan.Item, error) {
	row := r.db.QueryRowContext(ctx,
		`SELECT `+planColumns+` FROM plan_items WHERE id = ? AND user_id = ?`, id, userID)
	return scanPlan(row)
}

func (r *PlanRepo) Create(ctx context.Context, userID string, item *plan.Item) error {
	var sortOrder int
	if err := r.db.QueryRowContext(ctx,
		`SELECT COALESCE(MAX(sort_order), 0) + 1 FROM plan_items WHERE user_id = ? AND plan_date = ?`,
		userID, item.PlanDate).Scan(&sortOrder); err != nil {
		return err
	}
	item.SortOrder = sortOrder
	_, err := r.db.ExecContext(ctx,
		`INSERT INTO plan_items (id, user_id, plan_date, title, doc_id, duration_min, done, sort_order)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
		item.ID, userID, item.PlanDate, item.Title, nullStringPtr(item.DocID), item.DurationMin, boolInt(item.Done), sortOrder)
	return err
}

func (r *PlanRepo) Update(ctx context.Context, userID string, item *plan.Item) error {
	res, err := r.db.ExecContext(ctx,
		`UPDATE plan_items SET plan_date = ?, title = ?, doc_id = ?, duration_min = ?, done = ?
		 WHERE id = ? AND user_id = ?`,
		item.PlanDate, item.Title, nullStringPtr(item.DocID), item.DurationMin, boolInt(item.Done), item.ID, userID)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return plan.ErrNotFound
	}
	return nil
}

func (r *PlanRepo) Delete(ctx context.Context, userID, id string) error {
	res, err := r.db.ExecContext(ctx, `DELETE FROM plan_items WHERE id = ? AND user_id = ?`, id, userID)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return plan.ErrNotFound
	}
	return nil
}

func nullStringPtr(v *string) any {
	if v == nil || *v == "" {
		return nil
	}
	return *v
}
