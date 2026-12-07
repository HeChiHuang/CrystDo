-- +goose Up
ALTER TABLE interview_sessions
  ADD COLUMN doc_ids JSON NULL,
  ADD COLUMN resume_note_ids JSON NULL;

-- +goose Down
ALTER TABLE interview_sessions
  DROP COLUMN doc_ids,
  DROP COLUMN resume_note_ids;
