-- +goose Up
ALTER TABLE users
  ADD COLUMN password_updated_at DATETIME(3) NULL AFTER password_hash,
  ADD COLUMN disabled_at        DATETIME(3) NULL AFTER password_updated_at;

CREATE TABLE refresh_tokens (
  id          VARCHAR(64)  NOT NULL,
  user_id     VARCHAR(64)  NOT NULL,
  family_id   VARCHAR(64)  NOT NULL,
  token_hash  BINARY(32)   NOT NULL,
  issued_at   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  expires_at  DATETIME(3)  NOT NULL,
  used_at     DATETIME(3)  NULL,
  revoked_at  DATETIME(3)  NULL,
  replaced_by VARCHAR(64)  NULL,
  user_agent  VARCHAR(255) NOT NULL DEFAULT '',
  ip          VARCHAR(45)  NOT NULL DEFAULT '',
  PRIMARY KEY (id),
  UNIQUE KEY uk_refresh_token (token_hash),
  KEY idx_refresh_family (family_id),
  KEY idx_refresh_user (user_id, revoked_at, expires_at),
  CONSTRAINT fk_refresh_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- +goose Down
DROP TABLE IF EXISTS refresh_tokens;
ALTER TABLE users
  DROP COLUMN disabled_at,
  DROP COLUMN password_updated_at;
