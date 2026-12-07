-- +goose Up
-- 用户对一道 CodeTop 题的掌握度。只存「我的标记」，不存题库：
-- 题号/题名是拉取时的快照，题干正文一律不进库。
CREATE TABLE question_mastery (
  id          VARCHAR(64)  NOT NULL,
  user_id     VARCHAR(64)  NOT NULL,
  question_id INT          NOT NULL,
  leetcode_no VARCHAR(32)  NOT NULL,
  title       VARCHAR(255) NOT NULL,
  difficulty  TINYINT      NOT NULL DEFAULT 0,
  mastery     VARCHAR(16)  NOT NULL DEFAULT 'todo',
  created_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uk_mastery_user_question (user_id, question_id),
  KEY idx_mastery_user_mastery (user_id, mastery)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- +goose Down
DROP TABLE IF EXISTS question_mastery;
