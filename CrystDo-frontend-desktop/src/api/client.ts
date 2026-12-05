/** 后端 API 客户端：base URL、token、401 自动刷新（single-flight）。 */

const BASE_KEY = 'crystdo.api.base'
const ACCESS_KEY = 'crystdo.api.access'
const REFRESH_KEY = 'crystdo.api.refresh'

export const DEFAULT_BASE_URL = 'http://127.0.0.1:8787'

export class ApiError extends Error {
  status: number
  code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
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
    const body = (await parse<{ error?: { code?: string; message?: string } }>(res)) ?? null
    throw new ApiError(res.status, body?.error?.code ?? 'http_error', body?.error?.message ?? `HTTP ${res.status}`)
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
}
