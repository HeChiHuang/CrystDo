# 术语表

起名前先查这里；表里已有的词直接用，不再讨论。新词定下来后补一行。

| 词 | 含义 | 不用 | 状态 |
| --- | --- | --- | --- |
| `library` | 整份笔记库（树 + 正文的快照） | data / vault / workspace / notes | 已定 |
| `section` | 左侧分区，树的第一层 | folder / category / group | 已定 |
| `node` | 树上的一个节点，`type` 区分目录与文档 | item / entry / element | 已定 |
| `doc` | 文档节点（`node.type = doc`） | page / article / file | 已定 |
| `content` | 文档正文（Markdown） | body / text / markdown | 已定 |
| `tag` | 文档标签 | label / keyword | 已定 |
| `profile` | 用户资料（昵称、handle、简介） | user / account / me | 已定 |
| `provider` | 模型服务配置（base_url + model + key） | channel / vendor / model | 已定 |
| `spec` | archify 的图定义 JSON（渲染输入） | config / dsl / blueprint | 已定 |
| `diagram` | 渲染出来的交互式图（HTML） | chart / figure / graph | 已定 |
| `preview` | 生成后未保存的图（`saved: false`） | draft / temp | 已定 |
| `library_version` | 整库版本号；`GET` 返回它，`PUT` 用 `base_version` 对不上就 409 | etag / revision | 已定 |
| `diagram_versions` | 架构图的历史版本表 | diagram_history | 待确认 |
| `plan_items` | 学习计划的条目（日期 + 标题 + 可选文档/时长） | study_tasks / study_plans | 待确认 |
| `mark` | 界面内的小尺度标识（一颗晶体），与 App 图标区分 | logo / icon / badge | 待确认 |
| `brand` | 品牌资源的母版目录（图标、封面、导出物） | assets / media | 待确认 |
| `resumes` | 简历（后端表，当前保留未接，本地优先） | resume_docs | 已定 |
| `help` | 面试中「求解答」的消息类型（不计分，score = NULL） | reveal / explain | 待确认 |
| `deltaSetLike` | CanvasEditor 的简历数据结构（绝对定位元素集合） | deltaSet / elements | 已定 |
| `codetop` | 只读题源（外部站点），只取题号 / 题名 / 难度 / 频度 / 最近考察，不存题干 | question_bank / 题库 | 已定 |
| `question_mastery` | 用户对某道题的掌握度表，一题一行，主键 `(user_id, question_id)` | codetop_questions / mastery_marks | 已定 |
| `mastery` | 掌握度四档：`todo` 未开始 / `learning` 在学 / `review` 待复习 / `mastered` 已掌握 | status / progress | 已定 |
| `review_crystal` | 复盘结晶：一次面试产出的可编辑诊断（总分 / 四维 / 该补 / 复习点 / 成熟度） | crystal / summary | 待确认 |
| `report_data` | 面试报告的结构化字段，编辑器读写的就是它 | report_json | 待确认 |
| `stage` | 结晶成熟度：`原料` → `半成品` → `晶体` | maturity | 待确认 |
| `recall_questions` | 复习题库（内置 153 道 + 个人补漏题） | question_bank | 待确认 |
| `recall_notes` | 单题笔记：原话、纠错、口述版、掌握度 | notes | 待确认 |
| `recall_sessions` | 复习会话（`teach` / `review`） | practice_session | 待确认 |
| `recall_reviews` | 间隔复习计划（`due_at`、复习阶段） | review_queue | 待确认 |
| `review_stage` | 复习阶段（1/3/7 天）；表里列名暂为 `stage`，和结晶成熟度同名，待改 | interval | 待确认 |

## 命名风格

| 场景 | 风格 | 例子 |
| --- | --- | --- |
| URL 路径 | 小写、短名词、kebab-case | `/api/v1/llm/providers`、`/diagrams/generate` |
| JSON 字段 | snake_case | `base_url`、`is_default`、`key_hint` |
| Go 标识符 | 大驼峰 / 小驼峰 | `ProviderView`、`providerID` |
| MySQL 表/列 | snake_case、复数表名 | `llm_providers`、`api_key_enc` |
| 界面文案 | 中文，技术名词保留英文 | 「模型设置」「archify」 |
| 文件名 | 小写、kebab-case | `candidate.ts`、`diagram-panel.tsx` |
