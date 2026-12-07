-- +goose Up
CREATE TABLE plan_items (
  id           VARCHAR(64)  NOT NULL,
  user_id      VARCHAR(64)  NOT NULL,
  plan_date    DATE         NOT NULL,
  title        VARCHAR(255) NOT NULL,
  doc_id       VARCHAR(64)  NULL,
  duration_min INT          NULL,
  done         TINYINT(1)   NOT NULL DEFAULT 0,
  sort_order   INT          NOT NULL DEFAULT 0,
  created_at   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_plan_user_date (user_id, plan_date, sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- +goose Down
DROP TABLE IF EXISTS plan_items;
