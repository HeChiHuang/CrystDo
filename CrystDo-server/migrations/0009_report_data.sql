-- +goose Up
ALTER TABLE interview_sessions ADD COLUMN report_data JSON NULL;

-- +goose Down
ALTER TABLE interview_sessions DROP COLUMN report_data;
