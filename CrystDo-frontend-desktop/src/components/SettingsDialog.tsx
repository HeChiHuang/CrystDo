import { useEffect, useMemo, useState } from 'react'
import { ApiError, api, clearTokens, getAccessToken, getBaseUrl, setBaseUrl } from '../api/client'
import type { AuthUser, ProviderView } from '../api/client'
import { Icon } from './ui'

interface FormState {
  id?: string
  name: string
  base_url: string
  model: string
  api_key: string
  is_default: boolean
}

const EMPTY_FORM: FormState = { name: '', base_url: '', model: '', api_key: '', is_default: true }

const PRESETS = [
  { label: 'DeepSeek 官方', base_url: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  { label: 'OpenAI', base_url: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  { label: '本地 Ollama', base_url: 'http://127.0.0.1:11434/v1', model: 'llama3.1' },
  { label: '自定义', base_url: '', model: '' },
]

function errorText(err: unknown): string {
  if (err instanceof ApiError) return `${err.code}：${err.message}`
  return err instanceof Error ? err.message : '未知错误'
}

export default function SettingsDialog({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<'model' | 'server'>('model')

  const [baseUrlDraft, setBaseUrlDraft] = useState(getBaseUrl())
  const [user, setUser] = useState<AuthUser | null>(null)
  const [loginHandle, setLoginHandle] = useState('')
  const [loginPassword, setLoginPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  const [providers, setProviders] = useState<ProviderView[]>([])
  const [form, setForm] = useState<FormState | null>(null)
  const [testResult, setTestResult] = useState<Record<string, string>>({})

  const authed = Boolean(user)
  const flash = (text: string) => {
    setMessage(text)
    window.setTimeout(() => setMessage(''), 2600)
  }

  const loadProviders = async () => {
    const data = await api.listProviders()
    setProviders(data.providers ?? [])
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  useEffect(() => {
    if (!getAccessToken()) return
    void (async () => {
      try {
        const me = await api.me()
        setUser(me.user)
        await loadProviders()
      } catch {
        clearTokens()
      }
    })()
  }, [])

  const doLogin = async () => {
    if (!loginHandle.trim() || !loginPassword) return
    setBusy(true)
    try {
      const result = await api.login(loginHandle.trim(), loginPassword)
      setUser(result.user)
      setLoginPassword('')
      await loadProviders()
      flash(`已登录：${result.user.handle}`)
    } catch (err) {
      flash(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  const doLogout = () => {
    api.logout()
    setUser(null)
    setProviders([])
    setForm(null)
    flash('已退出登录')
  }

  const saveBaseUrl = () => {
    setBaseUrl(baseUrlDraft)
    flash('服务端地址已保存')
  }

  const openCreate = () => {
    setForm({ ...EMPTY_FORM, is_default: providers.length === 0 })
    setTab('model')
  }

  const openEdit = (p: ProviderView) => {
    setForm({ id: p.id, name: p.name, base_url: p.base_url, model: p.model, api_key: '', is_default: p.is_default })
  }

  const saveProvider = async () => {
    if (!form) return
    setBusy(true)
    try {
      if (form.id) {
        await api.updateProvider(form.id, {
          name: form.name,
          base_url: form.base_url,
          model: form.model,
          api_key: form.api_key || undefined,
          is_default: form.is_default,
        })
      } else {
        await api.createProvider({
          name: form.name,
          base_url: form.base_url,
          model: form.model,
          api_key: form.api_key,
          is_default: form.is_default,
        })
      }
      setForm(null)
      await loadProviders()
      flash('已保存')
    } catch (err) {
      flash(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  const removeProvider = async (p: ProviderView) => {
    if (!window.confirm(`删除「${p.name}」？`)) return
    try {
      await api.deleteProvider(p.id)
      await loadProviders()
      flash('已删除')
    } catch (err) {
      flash(errorText(err))
    }
  }

  const makeDefault = async (p: ProviderView) => {
    try {
      await api.updateProvider(p.id, {
        name: p.name,
        base_url: p.base_url,
        model: p.model,
        is_default: true,
      })
      await loadProviders()
      flash(`默认模型：${p.name}`)
    } catch (err) {
      flash(errorText(err))
    }
  }

  const testProvider = async (p: ProviderView) => {
    setTestResult((prev) => ({ ...prev, [p.id]: '测试中…' }))
    try {
      const res = await api.testProvider(p.id)
      setTestResult((prev) => ({ ...prev, [p.id]: `✓ ${res.model} · ${res.latency_ms}ms` }))
    } catch (err) {
      setTestResult((prev) => ({ ...prev, [p.id]: `✗ ${errorText(err)}` }))
    }
  }

  const presetOptions = useMemo(() => PRESETS, [])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-6">
      <div className="relative flex h-[560px] w-[780px] max-w-full flex-col overflow-hidden rounded-xl border border-line bg-panel shadow-2xl">
        <header className="flex h-11 shrink-0 items-center gap-3 border-b border-line px-4">
          <span className="text-[13px] font-medium text-fg">设置</span>
          {message ? <span className="text-[11px] text-warn">{message}</span> : null}
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭设置"
            className="ml-auto inline-flex h-6 items-center rounded-md border border-line px-2 text-[11px] text-fg2 hover:border-line2 hover:text-fg"
          >
            关闭 Esc
          </button>
        </header>

        <div className="flex min-h-0 flex-1">
          <nav className="w-[148px] shrink-0 border-r border-line p-2">
            {(
              [
                ['model', '模型'],
                ['server', '服务端'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                aria-label={key === 'model' ? '模型页' : '服务端页'}
                className={`mb-0.5 flex h-7 w-full items-center rounded-md px-2 text-left text-[12px] transition-colors ${
                  tab === key ? 'bg-panel3 text-fg' : 'text-dim hover:bg-panel2 hover:text-fg2'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          <div className="min-w-0 flex-1 overflow-y-auto p-4">
            {tab === 'server' ? (
              <section className="space-y-4">
                <div>
                  <label className="mb-1 block text-[11px] text-dim">服务端地址</label>
                  <div className="flex gap-2">
                    <input
                      value={baseUrlDraft}
                      onChange={(e) => setBaseUrlDraft(e.target.value)}
                      placeholder="http://127.0.0.1:8787"
                      className="h-8 flex-1 rounded-md border border-line bg-bg px-2 text-[12px] text-fg outline-none focus:border-line2"
                    />
                    <button
                      type="button"
                      onClick={saveBaseUrl}
                      className="h-8 rounded-md bg-accent px-3 text-[11.5px] font-medium text-white hover:brightness-110"
                    >
                      保存
                    </button>
                  </div>
                </div>

                <div className="rounded-lg border border-line p-3">
                  <p className="text-[11.5px] text-fg2">登录状态</p>
                  {authed && user ? (
                    <div className="mt-2 flex items-center gap-2 text-[12px] text-fg">
                      <span className="rounded bg-panel2 px-1.5 py-0.5 text-[10.5px] text-dim">已登录</span>
                      <span>{user.display_name || user.handle}</span>
                      <span className="text-[10.5px] text-dim">@{user.handle}</span>
                      <button
                        type="button"
                        onClick={doLogout}
                        className="ml-auto h-6 rounded-md border border-line px-2 text-[11px] text-fg2 hover:border-line2 hover:text-fg"
                      >
                        退出登录
                      </button>
                    </div>
                  ) : (
                    <div className="mt-2 flex items-center gap-2">
                      <input
                        value={loginHandle}
                        onChange={(e) => setLoginHandle(e.target.value)}
                        placeholder="handle"
                        className="h-8 w-[140px] rounded-md border border-line bg-bg px-2 text-[12px] text-fg outline-none focus:border-line2"
                      />
                      <input
                        type="password"
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void doLogin()
                        }}
                        placeholder="密码"
                        className="h-8 w-[160px] rounded-md border border-line bg-bg px-2 text-[12px] text-fg outline-none focus:border-line2"
                      />
                      <button
                        type="button"
                        onClick={() => void doLogin()}
                        aria-label="登录"
                        disabled={busy}
                        className="h-8 rounded-md bg-accent px-3 text-[11.5px] font-medium text-white hover:brightness-110 disabled:opacity-50"
                      >
                        登录
                      </button>
                    </div>
                  )}
                </div>
              </section>
            ) : (
              <section className="space-y-3">
                {!authed ? (
                  <div className="rounded-lg border border-dashed border-line p-4 text-[12px] text-dim">
                    先在「服务端」里登录，才能管理模型配置。
                  </div>
                ) : (
                  <>
                    <div className="flex items-center">
                      <p className="text-[12px] font-medium text-fg">模型服务</p>
                      <button
                        type="button"
                        onClick={openCreate}
                        aria-label="添加模型"
                        className="ml-auto inline-flex h-6 items-center gap-1 rounded-md bg-accent px-2 text-[11px] font-medium text-white hover:brightness-110"
                      >
                        <Icon name="plus" className="h-2.5 w-2.5" />
                        添加模型
                      </button>
                    </div>

                    {providers.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-line p-4 text-[12px] text-dim">
                        还没有配置模型。点「添加模型」填 API Key，生成架构图时会用到。
                      </div>
                    ) : (
                      <ul className="space-y-2">
                        {providers.map((p) => (
                          <li key={p.id} className="rounded-lg border border-line bg-bg/40 p-3">
                            <div className="flex items-center gap-2">
                              <span className="text-[12.5px] font-medium text-fg">{p.name}</span>
                              {p.is_default ? (
                                <span className="rounded bg-accent/15 px-1.5 py-0.5 text-[10px] text-accent-text">
                                  默认
                                </span>
                              ) : null}
                              <span className="ml-auto text-[10.5px] text-dim">{p.key_hint}</span>
                            </div>
                            <div className="mt-1 text-[10.5px] text-dim">
                              {p.model} · {p.base_url}
                            </div>
                            {testResult[p.id] ? (
                              <div className="mt-1 text-[10.5px] text-fg2">{testResult[p.id]}</div>
                            ) : null}
                            <div className="mt-2 flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void testProvider(p)}
                                aria-label="测试模型"
                                className="h-6 rounded-md border border-line px-2 text-[10.5px] text-fg2 hover:border-line2 hover:text-fg"
                              >
                                测试
                              </button>
                              <button
                                type="button"
                                onClick={() => openEdit(p)}
                                className="h-6 rounded-md border border-line px-2 text-[10.5px] text-fg2 hover:border-line2 hover:text-fg"
                              >
                                编辑
                              </button>
                              {!p.is_default ? (
                                <button
                                  type="button"
                                  onClick={() => void makeDefault(p)}
                                  className="h-6 rounded-md border border-line px-2 text-[10.5px] text-fg2 hover:border-line2 hover:text-fg"
                                >
                                  设为默认
                                </button>
                              ) : null}
                              <button
                                type="button"
                                onClick={() => void removeProvider(p)}
                                className="ml-auto h-6 rounded-md px-2 text-[10.5px] text-danger hover:bg-danger-soft"
                              >
                                删除
                              </button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </>
                )}
              </section>
            )}
          </div>
        </div>

        {form ? (
          <ProviderForm
            form={form}
            busy={busy}
            presets={presetOptions}
            onChange={setForm}
            onCancel={() => setForm(null)}
            onSave={() => void saveProvider()}
          />
        ) : null}
      </div>
    </div>
  )
}

function ProviderForm({
  form,
  busy,
  presets,
  onChange,
  onCancel,
  onSave,
}: {
  form: FormState
  busy: boolean
  presets: typeof PRESETS
  onChange: (next: FormState) => void
  onCancel: () => void
  onSave: () => void
}) {
  const set = (patch: Partial<FormState>) => onChange({ ...form, ...patch })

  return (
    <div className="absolute inset-0 flex items-center justify-center bg-black/40 p-6">
      <div className="w-[460px] rounded-xl border border-line bg-panel p-4 shadow-2xl">
        <div className="mb-3 flex items-center">
          <span className="text-[12.5px] font-medium text-fg">{form.id ? '编辑模型' : '添加模型'}</span>
          <button
            type="button"
            onClick={onCancel}
            className="ml-auto text-[11px] text-dim hover:text-fg"
            aria-label="关闭"
          >
            ✕
          </button>
        </div>

        <div className="space-y-2.5">
          <label className="block">
            <span className="mb-1 block text-[10.5px] text-dim">预设</span>
            <select
              onChange={(e) => {
                const preset = presets.find((item) => item.label === e.target.value)
                if (!preset) return
                set({ name: preset.label, base_url: preset.base_url, model: preset.model })
              }}
              className="h-8 w-full rounded-md border border-line bg-bg px-2 text-[12px] text-fg outline-none focus:border-line2"
              defaultValue=""
            >
              <option value="" disabled>
                选一个，或直接填下面的字段
              </option>
              {presets.map((preset) => (
                <option key={preset.label} value={preset.label}>
                  {preset.label}
                </option>
              ))}
            </select>
          </label>

          <Field label="名称" value={form.name} onChange={(v) => set({ name: v })} placeholder="DeepSeek 官方" />
          <Field
            label="Base URL"
            value={form.base_url}
            onChange={(v) => set({ base_url: v })}
            placeholder="https://api.deepseek.com/v1"
          />
          <Field label="模型" value={form.model} onChange={(v) => set({ model: v })} placeholder="deepseek-chat" />
          <Field
            label={form.id ? 'API Key（留空 = 不修改）' : 'API Key'}
            value={form.api_key}
            onChange={(v) => set({ api_key: v })}
            placeholder="sk-..."
            password
          />

          <label className="flex items-center gap-2 text-[11.5px] text-fg2">
            <input
              type="checkbox"
              checked={form.is_default}
              onChange={(e) => set({ is_default: e.target.checked })}
            />
            设为默认模型
          </label>
        </div>

        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="h-7 rounded-md border border-line px-3 text-[11.5px] text-fg2 hover:border-line2 hover:text-fg"
          >
            取消
          </button>
          <button
            type="button"
            onClick={onSave}
            aria-label="保存模型"
            disabled={busy}
            className="h-7 rounded-md bg-accent px-3 text-[11.5px] font-medium text-white hover:brightness-110 disabled:opacity-50"
          >
            保存
          </button>
        </div>
      </div>
    </div>
  )
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  password,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
  password?: boolean
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-[10.5px] text-dim">{label}</span>
      <input
        type={password ? 'password' : 'text'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="h-8 w-full rounded-md border border-line bg-bg px-2 text-[12px] text-fg outline-none focus:border-line2"
      />
    </label>
  )
}
