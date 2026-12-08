-- +goose Up
CREATE TABLE recall_questions (
  id         VARCHAR(96)  NOT NULL,
  user_id    VARCHAR(64)  NULL,
  code       VARCHAR(64)  NOT NULL,
  module     VARCHAR(64)  NOT NULL,
  section    VARCHAR(64)  NOT NULL,
  points     TEXT         NOT NULL,
  level      ENUM('P0','P1','P2') NOT NULL DEFAULT 'P1',
  source     ENUM('general','resume','project','gap') NOT NULL DEFAULT 'general',
  guide_path VARCHAR(255) NOT NULL DEFAULT '',
  core       TINYINT(1)   NOT NULL DEFAULT 1,
  created_at DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_recall_q_user (user_id, module),
  KEY idx_recall_q_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE recall_config (
  user_id    VARCHAR(64) NOT NULL,
  depth      TINYINT     NOT NULL DEFAULT 2,
  modules    JSON        NULL,
  notes_dir  VARCHAR(512) NOT NULL DEFAULT '',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE recall_notes (
  id            VARCHAR(64)  NOT NULL,
  user_id       VARCHAR(64)  NOT NULL,
  question_id   VARCHAR(96)  NOT NULL,
  original_text MEDIUMTEXT   NOT NULL,
  corrections   JSON         NULL,
  oral_short    TEXT         NOT NULL,
  oral_long     MEDIUMTEXT   NOT NULL,
  followups     JSON         NULL,
  mastery       TINYINT      NOT NULL DEFAULT 0,
  mastery_reason VARCHAR(255) NOT NULL DEFAULT '',
  created_at    DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at    DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uk_recall_note (user_id, question_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE recall_sessions (
  id                  VARCHAR(64) NOT NULL,
  user_id             VARCHAR(64) NOT NULL,
  mode                ENUM('teach','review') NOT NULL DEFAULT 'teach',
  status              ENUM('active','finished') NOT NULL DEFAULT 'active',
  current_question_id VARCHAR(96) NULL,
  depth               TINYINT     NOT NULL DEFAULT 2,
  started_at          DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  finished_at         DATETIME(3) NULL,
  PRIMARY KEY (id),
  KEY idx_recall_sessions_user (user_id, started_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE recall_messages (
  id         VARCHAR(64) NOT NULL,
  session_id VARCHAR(64) NOT NULL,
  role       ENUM('assistant','user') NOT NULL,
  kind       ENUM('question','original','correction','oral','followup') NOT NULL,
  content    MEDIUMTEXT  NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_recall_messages (session_id, created_at),
  CONSTRAINT fk_recall_msg_session FOREIGN KEY (session_id) REFERENCES recall_sessions (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE recall_reviews (
  id            VARCHAR(64) NOT NULL,
  user_id       VARCHAR(64) NOT NULL,
  question_id   VARCHAR(96) NOT NULL,
  due_at        DATETIME(3) NOT NULL,
  stage         TINYINT     NOT NULL DEFAULT 1,
  interval_days INT         NOT NULL DEFAULT 1,
  last_result   ENUM('pass','fail') NULL,
  updated_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uk_recall_review (user_id, question_id),
  KEY idx_recall_due (user_id, due_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- +goose Down
DROP TABLE IF EXISTS recall_reviews;
DROP TABLE IF EXISTS recall_messages;
DROP TABLE IF EXISTS recall_sessions;
DROP TABLE IF EXISTS recall_notes;
DROP TABLE IF EXISTS recall_config;
DROP TABLE IF EXISTS recall_questions;
