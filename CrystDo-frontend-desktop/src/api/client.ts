/** 后端 API 客户端：base URL、token、401 自动刷新（single-flight）。 */

const BASE_KEY = 'crystdo.api.base'
const ACCESS_KEY = 'crystdo.api.access'
const REFRESH_KEY = 'crystdo.api.refresh'

export const DEFAULT_BASE_URL = 'http://127.0.0.1:8787'

export class ApiError extends Error {
  status: number
  code: string
  details?: Record<string, unknown>

  constructor(status: number, code: string, message: string, details?: Record<string, unknown>) {
    super(message)
    this.status = status
    this.code = code
    this.details = details
  }
}

export function getBaseUrl(): string {
  return localStorage.getItem(BASE_KEY) || DEFAULT_BASE_URL
}

export function setBaseUrl(url: string): void {
  localStorage.setItem(BASE_KEY, url.trim().replace(/\/+$/, ''))
}

export function getAccessToken(): string | null {
  return localStorage.getItem(ACCESS_KEY)
}

export function setTokens(access: string, refresh?: string): void {
  localStorage.setItem(ACCESS_KEY, access)
  if (refresh) localStorage.setItem(REFRESH_KEY, refresh)
}

export function clearTokens(): void {
  localStorage.removeItem(ACCESS_KEY)
  localStorage.removeItem(REFRESH_KEY)
}

export function getRefreshToken(): string | null {
  return localStorage.getItem(REFRESH_KEY)
}

interface RequestOptions {
  method?: string
  body?: unknown
  auth?: boolean
}

async function parse<T>(res: Response): Promise<T> {
  const text = await res.text()
  if (!text) return undefined as T
  try {
    return JSON.parse(text) as T
  } catch {
    return text as unknown as T
  }
}

async function raw(path: string, options: RequestOptions, token: string | null): Promise<Response> {
  const headers: Record<string, string> = {}
  if (options.body !== undefined) headers['Content-Type'] = 'application/json'
  if (token) headers.Authorization = `Bearer ${token}`

  return fetch(`${getBaseUrl()}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  })
}

let refreshing: Promise<boolean> | null = null

async function refreshOnce(): Promise<boolean> {
  if (refreshing) return refreshing
  refreshing = (async () => {
    const refreshToken = getRefreshToken()
    if (!refreshToken) return false
    const res = await raw('/api/v1/auth/refresh', { method: 'POST', body: { refresh_token: refreshToken } }, null)
    if (!res.ok) {
      clearTokens()
      return false
    }
    const data = (await parse<{ access_token: string; refresh_token: string }>(res)) ?? null
    if (!data) return false
    setTokens(data.access_token, data.refresh_token)
    return true
  })()
  try {
    return await refreshing
  } finally {
    refreshing = null
  }
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const useAuth = options.auth !== false
  let res = await raw(path, options, useAuth ? getAccessToken() : null)

  if (res.status === 401 && useAuth) {
    const body = (await parse<{ error?: { code?: string } }>(res.clone())) ?? null
    const code = body?.error?.code
    if (code === 'token_expired' || code === 'unauthorized') {
      if (await refreshOnce()) {
        res = await raw(path, options, getAccessToken())
      }
    }
  }

  if (!res.ok) {
    const body = (await parse<{ error?: { code?: string; message?: string; details?: Record<string, unknown> } }>(res)) ?? null
    throw new ApiError(
      res.status,
      body?.error?.code ?? 'http_error',
      body?.error?.message ?? `HTTP ${res.status}`,
      body?.error?.details,
    )
  }
  return parse<T>(res)
}

/* ---------------- 接口 ---------------- */

export interface AuthUser {
  id: string
  handle: string
  display_name: string
  bio: string
  avatar_url: string
}

export interface LoginResult {
  access_token: string
  refresh_token: string
  expires_in: number
  user: AuthUser
}

export interface ProviderView {
  id: string
  name: string
  base_url: string
  model: string
  key_hint: string
  is_default: boolean
  updated_at: string
}

export interface ProviderInput {
  name: string
  base_url: string
  model: string
  api_key?: string
  is_default?: boolean
}

export const api = {
  async login(handle: string, password: string): Promise<LoginResult> {
    const result = await request<LoginResult>('/api/v1/auth/login', {
      method: 'POST',
      body: { handle, password },
      auth: false,
    })
    setTokens(result.access_token, result.refresh_token)
    return result
  },

  logout(): void {
    clearTokens()
  },

  me(): Promise<{ user: AuthUser }> {
    return request('/api/v1/auth/me')
  },

  listProviders(): Promise<{ providers: ProviderView[] }> {
    return request('/api/v1/llm/providers')
  },

  createProvider(input: ProviderInput): Promise<{ provider: ProviderView }> {
    return request('/api/v1/llm/providers', { method: 'POST', body: input })
  },

  updateProvider(id: string, input: ProviderInput): Promise<{ provider: ProviderView }> {
    return request(`/api/v1/llm/providers/${encodeURIComponent(id)}`, { method: 'PUT', body: input })
  },

  deleteProvider(id: string): Promise<void> {
    return request(`/api/v1/llm/providers/${encodeURIComponent(id)}`, { method: 'DELETE' })
  },

  testProvider(id: string): Promise<{ ok: boolean; model: string; latency_ms: number }> {
    return request(`/api/v1/llm/providers/${encodeURIComponent(id)}/test`, { method: 'POST', body: {} })
  },

  generateDiagram(input: {
    title: string
    content: string
    feedback?: string
    previous_spec?: unknown
  }): Promise<{ spec: unknown }> {
    return request('/api/v1/diagrams/generate', { method: 'POST', body: input })
  },

  getLibrary(): Promise<LibrarySnapshot> {
    return request('/api/v1/library')
  },

  putLibrary(body: { base_version: number; sections: unknown[]; contents: Record<string, string> }): Promise<{ library_version: number }> {
    return request('/api/v1/library', { method: 'PUT', body })
  },

  listInterviewStyles(): Promise<{ styles: InterviewStyle[] }> {
    return request('/api/v1/interview/styles')
  },

  createStyle(input: { name: string; description: string; prompt: string }): Promise<{ style: InterviewStyle }> {
    return request('/api/v1/interview/styles', { method: 'POST', body: input })
  },

  listResumeNotes(): Promise<{ notes: ResumeNote[] }> {
    return request('/api/v1/interview/resume-notes')
  },

  createResumeNote(input: { title: string; content: string }): Promise<{ note: ResumeNote }> {
    return request('/api/v1/interview/resume-notes', { method: 'POST', body: input })
  },

  deleteResumeNote(id: string): Promise<void> {
    return request(`/api/v1/interview/resume-notes/${encodeURIComponent(id)}`, { method: 'DELETE' })
  },

  listInterviews(): Promise<{ sessions: InterviewSession[] }> {
    return request('/api/v1/interview/sessions')
  },

  createInterview(input: CreateInterviewInput): Promise<{ session: InterviewSession }> {
    return request('/api/v1/interview/sessions', { method: 'POST', body: input })
  },

  getInterview(id: string): Promise<InterviewDetail> {
    return request(`/api/v1/interview/sessions/${encodeURIComponent(id)}`)
  },

  startInterview(id: string, onDelta: (text: string) => void): Promise<string> {
    return sseRequest(`/api/v1/interview/sessions/${encodeURIComponent(id)}/start`, {}, onDelta)
  },

  answerInterview(id: string, content: string, onDelta: (text: string) => void): Promise<string> {
    return sseRequest(`/api/v1/interview/sessions/${encodeURIComponent(id)}/answer`, { content }, onDelta)
  },

  helpInterview(id: string, onDelta: (text: string) => void): Promise<string> {
    return sseRequest(`/api/v1/interview/sessions/${encodeURIComponent(id)}/help`, {}, onDelta)
  },

  updateInterviewReport(id: string, report: string, reportData?: unknown): Promise<{ ok: boolean }> {
    return request(`/api/v1/interview/sessions/${encodeURIComponent(id)}/report`, {
      method: 'PUT',
      body: { report, report_data: reportData === undefined ? undefined : JSON.stringify(reportData) },
    })
  },

  finishInterview(id: string, onDelta: (text: string) => void): Promise<string> {
    return sseRequest(`/api/v1/interview/sessions/${encodeURIComponent(id)}/finish`, {}, onDelta)
  },

  listPlan(date: string): Promise<{ items: PlanItem[] }> {
    return request(`/api/v1/plan/items?date=${encodeURIComponent(date)}`)
  },

  createPlan(input: { plan_date: string; title: string; doc_id?: string | null; duration_min?: number | null }): Promise<{ item: PlanItem }> {
    return request('/api/v1/plan/items', { method: 'POST', body: input })
  },

  updatePlan(id: string, patch: { title?: string; done?: boolean; duration_min?: number | null; doc_id?: string | null }): Promise<{ item: PlanItem }> {
    return request(`/api/v1/plan/items/${encodeURIComponent(id)}`, { method: 'PUT', body: patch })
  },

  deletePlan(id: string): Promise<void> {
    return request(`/api/v1/plan/items/${encodeURIComponent(id)}`, { method: 'DELETE' })
  },

  /** CodeTop 题源：只读搜索，题干正文不落地 */
  searchCodeTop(query: string): Promise<{ questions: CodeTopQuestion[] }> {
    return request(`/api/v1/codetop/search?q=${encodeURIComponent(query)}`)
  },

  listMastery(): Promise<{ marks: MasteryMark[] }> {
    return request('/api/v1/codetop/mastery')
  },

  putMastery(
    questionId: number,
    input: { leetcode_no: string; title: string; difficulty: number; mastery: MasteryStatus },
  ): Promise<{ mark: MasteryMark }> {
    return request(`/api/v1/codetop/mastery/${questionId}`, { method: 'PUT', body: input })
  },

  deleteMastery(questionId: number): Promise<void> {
    return request(`/api/v1/codetop/mastery/${questionId}`, { method: 'DELETE' })
  },

  listResumes(): Promise<{ resumes: ResumeSummary[] }> {
    return request('/api/v1/resumes')
  },

  createResume(input: { title: string; data: string }): Promise<{ resume: ResumeRecord }> {
    return request('/api/v1/resumes', { method: 'POST', body: input })
  },

  getResume(id: string): Promise<ResumeRecord> {
    return request(`/api/v1/resumes/${encodeURIComponent(id)}`)
  },

  updateResume(id: string, input: { title: string; data: string }): Promise<{ resume: ResumeRecord }> {
    return request(`/api/v1/resumes/${encodeURIComponent(id)}`, { method: 'PUT', body: input })
  },

  deleteResume(id: string): Promise<void> {
    return request(`/api/v1/resumes/${encodeURIComponent(id)}`, { method: 'DELETE' })
  },
  listRecallQuestions(modules?: string[]): Promise<{ questions: RecallQuestion[] }> {
    const query = modules && modules.length > 0 ? `?modules=${encodeURIComponent(modules.join(','))}` : ''
    return request(`/api/v1/recall/questions${query}`)
  },

  bootstrapLibrary(preset: 'author' = 'author'): Promise<{ library_version: number }> {
    return request('/api/v1/library/bootstrap', { method: 'POST', body: { preset } })
  },
  getRecallConfig(): Promise<RecallConfig> {
    return request('/api/v1/recall/config')
  },

  saveRecallConfig(input: RecallConfig): Promise<RecallConfig> {
    return request('/api/v1/recall/config', { method: 'PUT', body: input })
  },

  getRecallNote(questionId: string): Promise<{ note: RecallNote | null }> {
    return request(`/api/v1/recall/notes/${encodeURIComponent(questionId)}`)
  },

  saveRecallNote(questionId: string, note: Partial<RecallNote>): Promise<{ note: RecallNote }> {
    return request(`/api/v1/recall/notes/${encodeURIComponent(questionId)}`, { method: 'PUT', body: note })
  },
  createRecallSession(mode: 'teach' | 'review', questionId?: string): Promise<{ session: RecallSession }> {
    return request('/api/v1/recall/sessions', { method: 'POST', body: { mode, question_id: questionId } })
  },

  getRecallSession(id: string): Promise<{ session: RecallSession }> {
    return request(`/api/v1/recall/sessions/${encodeURIComponent(id)}`)
  },

  recallAsk(id: string, onDelta: (text: string) => void): Promise<string> {
    return sseRequest(`/api/v1/recall/sessions/${encodeURIComponent(id)}/ask`, {}, onDelta)
  },

  recallAnswer(id: string, content: string, onDelta: (text: string) => void): Promise<string> {
    return sseRequest(`/api/v1/recall/sessions/${encodeURIComponent(id)}/answer`, { content }, onDelta)
  },

  recallMastery(id: string, mastery: number): Promise<{ session: RecallSession }> {
    return request(`/api/v1/recall/sessions/${encodeURIComponent(id)}/mastery`, { method: 'POST', body: { mastery } })
  },
}

export interface ResumeSummary {
  id: string
  title: string
  updated_at: string
}

export interface ResumeRecord extends ResumeSummary {
  data: string
}

export interface PlanItem {
  id: string
  plan_date: string
  title: string
  doc_id: string | null
  duration_min: number | null
  done: boolean
  sort_order: number
  created_at: string
}

/** 掌握度四档，和后端 mastery 包的常量一一对应 */
export type MasteryStatus = 'todo' | 'learning' | 'mastered' | 'review'

/** 题源返回的一道题（不含题干） */
export interface CodeTopQuestion {
  question_id: number
  leetcode_no: string
  title: string
  level: number
  frequency: number
  last_seen: string
}

/** 我对一道题的掌握度标记 */
export interface MasteryMark {
  id: string
  question_id: number
  leetcode_no: string
  title: string
  difficulty: number
  mastery: MasteryStatus
  updated_at: string
}

export interface InterviewStyle {
  id: string
  name: string
  description: string
  prompt: string
  builtin: boolean
}

export interface ResumeNote {
  id: string
  title: string
  content: string
  sort_order: number
}

export interface InterviewSession {
  id: string
  title: string
  status: 'active' | 'finished'
  style_id: string
  provider_id: string
  question_count: number
  difficulty: string
  focus: string
  report: string
  report_data: Record<string, unknown> | null
  doc_ids: string[]
  resume_note_ids: string[]
  created_at: string
  finished_at: string | null
}

export interface InterviewMessage {
  id: string
  role: 'assistant' | 'user'
  kind: 'question' | 'answer' | 'feedback' | 'report'
  question_no: number
  score: number | null
  content: string
  created_at: string
}

export interface InterviewDetail extends InterviewSession {
  messages: InterviewMessage[]
}

export interface CreateInterviewInput {
  title?: string
  style_id: string
  provider_id?: string
  question_count: number
  difficulty?: string
  focus?: string[]
  doc_ids?: string[]
  resume_note_ids?: string[]
  manual?: string
}

/** SSE：POST + Bearer，逐段回调；返回完整文本。 */
async function sseRequest(path: string, body: unknown, onDelta: (text: string) => void): Promise<string> {
  const call = () =>
    fetch(`${getBaseUrl()}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${getAccessToken() ?? ''}`,
      },
      body: JSON.stringify(body ?? {}),
    })

  let res = await call()
  if (res.status === 401) {
    const ok = await refreshOnce()
    if (ok) res = await call()
  }

  if (!res.ok || !res.body) {
    const text = await res.text().catch(() => '')
    let payload: { error?: { code?: string; message?: string; details?: Record<string, unknown> } } | null = null
    try {
      payload = JSON.parse(text)
    } catch {
      payload = null
    }
    throw new ApiError(
      res.status,
      payload?.error?.code ?? 'http_error',
      payload?.error?.message ?? `HTTP ${res.status}`,
      payload?.error?.details,
    )
  }

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let full = ''

  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const parts = buffer.split('\n\n')
    buffer = parts.pop() ?? ''
    for (const part of parts) {
      const lines = part.split('\n')
      const event = lines.find((line) => line.startsWith('event:'))?.slice(6).trim()
      const data = lines.find((line) => line.startsWith('data:'))?.slice(5).trim()
      if (!event || !data) continue
      const payload = JSON.parse(data)
      if (event === 'delta') {
        full += payload.text ?? ''
        onDelta(payload.text ?? '')
      } else if (event === 'done') {
        full = payload.content ?? full
      } else if (event === 'error') {
        throw new ApiError(502, payload.code ?? 'stream_error', payload.message ?? '流式输出失败')
      }
    }
  }
  return full
}

export interface LibrarySnapshot {
  library_version: number
  sections: unknown[]
  contents: Record<string, string>
}

export interface RecallQuestion {
  id: string
  code: string
  module: string
  section: string
  points: string
  level: 'P0' | 'P1' | 'P2'
  source: 'general' | 'resume' | 'project' | 'gap'
  guide_path: string
  core: boolean
  note?: { mastery: number; updated_at: string }
}

export interface RecallConfig {
  depth: number
  modules: string[]
  notes_dir: string
}

export interface RecallNote {
  id: string
  question_id: string
  original_text: string
  corrections: string
  oral_short: string
  oral_long: string
  followups: string
  mastery: number
  mastery_reason: string
  updated_at: string
}
export interface RecallSession {
  id: string
  mode: 'teach' | 'review'
  status: 'active' | 'finished'
  current_question_id: string
  depth: number
  started_at: string
  finished_at: string | null
  messages?: RecallMessage[]
  question?: RecallQuestion
}

export interface RecallMessage {
  id: string
  role: 'assistant' | 'user'
  kind: 'question' | 'original' | 'correction' | 'oral' | 'followup'
  content: string
  created_at: string
}