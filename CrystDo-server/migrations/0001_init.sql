-- +goose Up
CREATE TABLE users (
  id              VARCHAR(64)  NOT NULL,
  handle          VARCHAR(64)  NOT NULL,
  display_name    VARCHAR(64)  NOT NULL,
  bio             VARCHAR(255) NOT NULL DEFAULT '',
  avatar_url      VARCHAR(512) NOT NULL DEFAULT '',
  password_hash   VARCHAR(255) NOT NULL,
  library_version BIGINT       NOT NULL DEFAULT 1,
  created_at      DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at      DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uk_users_handle (handle)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE sections (
  id         VARCHAR(64)  NOT NULL,
  user_id    VARCHAR(64)  NOT NULL,
  title      VARCHAR(128) NOT NULL,
  icon       VARCHAR(16)  NOT NULL DEFAULT '📁',
  sort_order INT          NOT NULL DEFAULT 0,
  created_at DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  deleted_at DATETIME(3)  NULL,
  PRIMARY KEY (id),
  KEY idx_sections_user (user_id, deleted_at, sort_order),
  CONSTRAINT fk_sections_user FOREIGN KEY (user_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE nodes (
  id         VARCHAR(64)  NOT NULL,
  user_id    VARCHAR(64)  NOT NULL,
  section_id VARCHAR(64)  NOT NULL,
  parent_id  VARCHAR(64)  NULL,
  type       ENUM('folder','doc') NOT NULL,
  title      VARCHAR(255) NOT NULL,
  sort_order INT          NOT NULL DEFAULT 0,
  progress   ENUM('unread','reading','mastered') NULL,
  version    BIGINT       NOT NULL DEFAULT 1,
  created_at DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  deleted_at DATETIME(3)  NULL,
  PRIMARY KEY (id),
  KEY idx_nodes_section (user_id, section_id, deleted_at),
  KEY idx_nodes_parent (parent_id, deleted_at, sort_order),
  CONSTRAINT fk_nodes_section FOREIGN KEY (section_id) REFERENCES sections (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE doc_contents (
  doc_id     VARCHAR(64) NOT NULL,
  body       MEDIUMTEXT  NOT NULL,
  body_hash  BINARY(32)  NOT NULL,
  version    BIGINT      NOT NULL DEFAULT 1,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (doc_id),
  CONSTRAINT fk_contents_doc FOREIGN KEY (doc_id) REFERENCES nodes (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE tags (
  id      VARCHAR(64)  NOT NULL,
  user_id VARCHAR(64)  NOT NULL,
  name    VARCHAR(64)  NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_tags_user_name (user_id, name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE node_tags (
  node_id VARCHAR(64) NOT NULL,
  tag_id  VARCHAR(64) NOT NULL,
  PRIMARY KEY (node_id, tag_id),
  KEY idx_node_tags_tag (tag_id),
  CONSTRAINT fk_nt_node FOREIGN KEY (node_id) REFERENCES nodes (id) ON DELETE CASCADE,
  CONSTRAINT fk_nt_tag  FOREIGN KEY (tag_id)  REFERENCES tags (id)  ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- +goose Down
DROP TABLE IF EXISTS node_tags;
DROP TABLE IF EXISTS tags;
DROP TABLE IF EXISTS doc_contents;
DROP TABLE IF EXISTS nodes;
DROP TABLE IF EXISTS sections;
DROP TABLE IF EXISTS users;
