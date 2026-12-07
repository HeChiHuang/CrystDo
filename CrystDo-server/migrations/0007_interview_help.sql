-- +goose Up
ALTER TABLE interview_messages
  MODIFY COLUMN kind ENUM('question','answer','feedback','report','help') NOT NULL;

-- +goose Down
ALTER TABLE interview_messages
  MODIFY COLUMN kind ENUM('question','answer','feedback','report') NOT NULL;
