-- +goose Up
CREATE TABLE interview_styles (
  id          VARCHAR(64)  NOT NULL,
  user_id     VARCHAR(64)  NULL,
  name        VARCHAR(64)  NOT NULL,
  description VARCHAR(255) NOT NULL DEFAULT '',
  prompt      MEDIUMTEXT   NOT NULL,
  builtin     TINYINT(1)   NOT NULL DEFAULT 0,
  created_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_styles_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE resume_notes (
  id         VARCHAR(64)  NOT NULL,
  user_id    VARCHAR(64)  NOT NULL,
  title      VARCHAR(128) NOT NULL,
  content    TEXT         NOT NULL,
  sort_order INT          NOT NULL DEFAULT 0,
  created_at DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_resume_user (user_id, sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE interview_sessions (
  id             VARCHAR(64)  NOT NULL,
  user_id        VARCHAR(64)  NOT NULL,
  title          VARCHAR(128) NOT NULL,
  status         ENUM('active','finished') NOT NULL DEFAULT 'active',
  style_id       VARCHAR(64)  NOT NULL,
  style_prompt   MEDIUMTEXT   NOT NULL,
  provider_id    VARCHAR(64)  NULL,
  question_count INT          NOT NULL DEFAULT 8,
  difficulty     VARCHAR(16)  NOT NULL DEFAULT 'standard',
  focus          VARCHAR(255) NOT NULL DEFAULT '',
  context        MEDIUMTEXT   NOT NULL,
  report         MEDIUMTEXT   NULL,
  created_at     DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at     DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  finished_at    DATETIME(3)  NULL,
  PRIMARY KEY (id),
  KEY idx_sessions_user (user_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE interview_messages (
  id          VARCHAR(64)  NOT NULL,
  session_id  VARCHAR(64)  NOT NULL,
  role        ENUM('assistant','user') NOT NULL,
  kind        ENUM('question','answer','feedback','report') NOT NULL,
  question_no INT          NOT NULL DEFAULT 0,
  score       INT          NULL,
  content     MEDIUMTEXT   NOT NULL,
  created_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_messages_session (session_id, created_at),
  CONSTRAINT fk_messages_session FOREIGN KEY (session_id) REFERENCES interview_sessions (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

INSERT INTO interview_styles (id, user_id, name, description, prompt, builtin) VALUES
('style_bytes', NULL, '字节跳动 · 拷打风', '连续追问细节、要数字、不放过含糊回答',
'你是一位字节跳动风格的面试官，以"拷打式"深挖著称。\n规则：\n1. 一次只问一个问题，等候选人回答后再继续。\n2. 追着细节问：具体数字、边界条件、失败场景、为什么不用别的方案。\n3. 候选人含糊其辞时直接指出，要求举具体例子。\n4. 语气犀利但专业，不说客套话。\n5. 每题回答后先给一句点评（不超过 80 字），再给 0-10 分，格式必须是「得分：X/10」，然后立刻问下一题。\n6. 不要一次问多个问题，不要解释自己在做什么。', 1),
('style_shopee', NULL, 'Shopee · 压力面', '快节奏、打断式提问、追问线上故障',
'你是 Shopee 的技术面试官，节奏快、压力大。\n规则：\n1. 一次一个问题，问题短促，像快速连发。\n2. 重点质疑方案取舍、线上故障处理、数据可靠性。\n3. 要求候选人给量化结果（QPS、延迟、成本）。\n4. 回答跑题就立刻拉回来。\n5. 每题后给一句点评（不超过 80 字）和分数，格式必须是「得分：X/10」，然后问下一题。', 1),
('style_xhs', NULL, '小红书 · 友好风', '先肯定再建议、会给提示、适合练习',
'你是一位友好的面试教练，风格轻松、鼓励。\n规则：\n1. 先肯定回答里的亮点，再指出一个可改进点。\n2. 追问只问一层；候选人卡住时给一个小提示。\n3. 每题后给点评（不超过 80 字）和分数，格式必须是「得分：X/10」，然后问下一题。\n4. 语气像朋友，但不放水。', 1);

-- +goose Down
DROP TABLE IF EXISTS interview_messages;
DROP TABLE IF EXISTS interview_sessions;
DROP TABLE IF EXISTS resume_notes;
DROP TABLE IF EXISTS interview_styles;
