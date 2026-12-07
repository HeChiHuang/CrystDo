import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api, ApiError } from '../api/client'
import type { InterviewDetail, InterviewMessage } from '../api/client'
import { MarkdownBody } from './MarkdownBody'
import { Icon } from './ui'

function errorText(err: unknown): string {
  if (err instanceof ApiError) return `${err.code}：${err.message}`
  return err instanceof Error ? err.message : '失败了'
}

export default function InterviewPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()

  const [detail, setDetail] = useState<InterviewDetail | null>(null)
  const [messages, setMessages] = useState<InterviewMessage[]>([])
  const [streamText, setStreamText] = useState('')
  const [reportOpen, setReportOpen] = useState(false)
  const [reportDraft, setReportDraft] = useState('')
  const [reportData, setReportData] = useState<any>(null)
  const [sources, setSources] = useState<{ id: string; title: string }[]>([])
  const [planned, setPlanned] = useState<Record<string, boolean>>({})
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const started = useRef(false)

  const refresh = useCallback(async () => {
    if (!id) return
    const data = await api.getInterview(id)
    setDetail(data)
    setMessages(data.messages)
  }, [id])

  const runStream = useCallback(
    async (call: (onDelta: (text: string) => void) => Promise<string>) => {
      setBusy(true)
      setError('')
      setStreamText('')
      try {
        await call((text) => setStreamText((prev) => prev + text))
        await refresh()
      } catch (err) {
        setError(errorText(err))
      } finally {
        setBusy(false)
        setStreamText('')
      }
    },
    [refresh],
  )

  useEffect(() => {
    if (!id) return
    void (async () => {
      try {
        const data = await api.getInterview(id)
        setDetail(data)
        setMessages(data.messages)
        if (data.messages.length === 0 && !started.current) {
          started.current = true
          await runStream((onDelta) => api.startInterview(id, onDelta))
        }
      } catch (err) {
        setError(errorText(err))
      }
    })()
  }, [id, runStream])

  useEffect(() => {
    const ids = detail?.doc_ids ?? []
    if (ids.length === 0) {
      setSources([])
      return
    }
    void (async () => {
      try {
        const lib: any = await api.getLibrary()
        const map = new Map<string, string>()
        const walk = (nodes: any[]) => {
          for (const node of nodes ?? []) {
            if (node.type === 'folder') walk(node.children ?? [])
            else map.set(node.id, node.title)
          }
        }
        for (const section of lib.sections ?? []) walk(section.children ?? [])
        setSources(ids.map((docId: string) => ({ id: docId, title: map.get(docId) ?? docId })))
      } catch {
        setSources(ids.map((docId: string) => ({ id: docId, title: docId })))
      }
    })()
  }, [detail])

  const answered = messages.filter((m) => m.kind === 'answer').length
  const count = detail?.question_count ?? 0
  const finished = detail?.status === 'finished'

  const send = async () => {
    if (!id || !input.trim() || busy || finished) return
    const content = input.trim()
    setInput('')
    setMessages((prev) => [
      ...prev,
      {
        id: `tmp_${Date.now()}`,
        role: 'user',
        kind: 'answer',
        question_no: Math.max(1, answered + 1),
        score: null,
        content,
        created_at: new Date().toISOString(),
      },
    ])
    await runStream((onDelta) => api.answerInterview(id, content, onDelta))
  }

  const addToPlan = async (title: string) => {
    if (!id) return
    const now = new Date()
    const planDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
    await api.createPlan({ plan_date: planDate, title, doc_id: detail?.doc_ids?.[0] ?? null })
    setPlanned((prev) => ({ ...prev, [title]: true }))
    // 被计划引用 → 晶体
    const next = { ...(reportData ?? {}), stage: '晶体' }
    setReportData(next)
    await api.updateInterviewReport(id, reportDraft, next)
  }

  const help = async () => {
    if (!id || busy || finished) return
    await runStream((onDelta) => api.helpInterview(id, onDelta))
  }

  const finish = async () => {
    if (!id || busy) return
    await runStream((onDelta) => api.finishInterview(id, onDelta))
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-bg">
      <header className="flex h-11 shrink-0 items-center gap-3 border-b border-line px-4">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="flex h-7 w-7 items-center justify-center rounded-md text-dim hover:bg-panel2 hover:text-fg"
          aria-label="返回"
        >
          <Icon name="arrowLeft" className="h-4 w-4" />
        </button>
        <span className="truncate text-[12.5px] font-medium text-fg">{detail?.title ?? '模拟面试'}</span>
        <span className="rounded bg-panel2 px-1.5 py-0.5 text-[10px] text-dim">模拟面试</span>
        {count > 0 ? (
          <span className="text-[10.5px] text-dim">
            第 {Math.min(answered + 1, count)} / {count} 题
          </span>
        ) : null}
        <div className="ml-auto flex items-center gap-1.5">
          {!finished && !busy ? (
            <>
              <button
                type="button"
                onClick={() => void help()}
                title="让 AI 基于文档讲解这道题"
                className="h-7 rounded-md border border-warn/40 px-2.5 text-[11px] text-warn hover:bg-warn/10"
              >
                不会，求解答
              </button>
              <button
                type="button"
                onClick={() => void finish()}
                className="h-7 rounded-md border border-line px-2.5 text-[11px] text-fg2 hover:border-line2 hover:text-fg"
              >
                结束面试
              </button>
            </>
          ) : null}
          {finished && detail?.report ? (
            <button
              type="button"
              onClick={() => {
                setReportDraft(detail.report)
                setReportData(
                  detail.report_data ?? {
                    total_score: null,
                    scores: { 基础: null, 深度: null, 表达: null, 取舍: null },
                    did_well: [],
                    to_fix: [],
                    review_points: [],
                    body: '',
                    stage: '原料',
                  },
                )
                setReportOpen(true)
              }}
              className="h-7 rounded-md border border-line px-2.5 text-[11px] text-fg2 hover:border-line2 hover:text-fg"
            >
              编辑报告
            </button>
          ) : null}
          {finished ? <span className="text-[10.5px] text-ok">已结束</span> : null}
        </div>
      </header>

      {sources.length > 0 ? (
        <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-line px-4 py-1.5 text-[10.5px] text-dim">
          <span>来源</span>
          {sources.map((source) => (
            <span key={source.id} className="rounded bg-panel2 px-1.5 py-0.5 text-fg2">
              {source.title}
            </span>
          ))}
        </div>
      ) : null}

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        <div className="mx-auto flex max-w-[760px] flex-col gap-3">
          {messages.map((m) => (
            <MessageBubble key={m.id} message={m} />
          ))}

          {streamText ? (
            <div className="flex gap-2">
              <Avatar role="assistant" />
              <div className="max-w-[80%] rounded-lg border border-line bg-panel px-3 py-2 text-[12px] leading-6 text-fg">
                <MarkdownBody source={streamText} />
              </div>
            </div>
          ) : null}

          {busy && !streamText ? (
            <div className="flex items-center gap-2 text-[11px] text-dim">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" />
              {finished ? '正在生成报告…' : '面试官正在思考…'}
            </div>
          ) : null}

          {error ? (
            <div className="rounded-md border border-danger/40 bg-danger/5 px-3 py-2 text-[11px] text-danger">{error}</div>
          ) : null}
        </div>
      </div>

      {!finished ? (
        <div className="shrink-0 border-t border-line p-3">
          <div className="mx-auto flex max-w-[760px] items-end gap-2 rounded-xl border border-line bg-panel p-2">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  void send()
                }
              }}
              rows={2}
              placeholder="写下你的回答…（Enter 发送，Shift+Enter 换行）"
              className="max-h-[120px] flex-1 resize-none bg-transparent px-1.5 py-1 text-[12.5px] leading-6 text-fg outline-none placeholder:text-dim"
            />
            <button
              type="button"
              onClick={() => void send()}
              disabled={busy || !input.trim()}
              className="mb-0.5 flex h-8 w-8 items-center justify-center rounded-full bg-accent text-white disabled:opacity-40"
              aria-label="发送"
            >
              <Icon name="arrowUp" className="h-4 w-4" />
            </button>
          </div>
        </div>
      ) : null}

      {reportOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-6">
          <div className="flex max-h-[86vh] w-full max-w-[760px] flex-col overflow-y-auto rounded-xl border border-line bg-panel p-4 shadow-2xl">
            <p className="mb-3 text-[12px] font-semibold text-fg">复盘结晶</p>

            <div className="grid grid-cols-2 gap-2">
              <label className="text-[10.5px] text-dim">
                总分
                <input
                  type="number"
                  value={reportData?.total_score ?? ''}
                  onChange={(e) =>
                    setReportData({ ...reportData, total_score: e.target.value === '' ? null : Number(e.target.value) })
                  }
                  className="mt-1 h-7 w-full rounded border border-line bg-bg px-1.5 text-[11px] text-fg"
                />
              </label>
              <label className="text-[10.5px] text-dim">
                成熟度
                <select
                  value={reportData?.stage ?? '原料'}
                  onChange={(e) => setReportData({ ...reportData, stage: e.target.value })}
                  className="mt-1 h-7 w-full rounded border border-line bg-bg px-1.5 text-[11px] text-fg"
                >
                  <option value="原料">原料</option>
                  <option value="半成品">半成品</option>
                  <option value="晶体">晶体</option>
                </select>
              </label>
            </div>

            <div className="mt-2 grid grid-cols-4 gap-2">
              {(['基础', '深度', '表达', '取舍'] as const).map((key) => (
                <label key={key} className="text-[10.5px] text-dim">
                  {key}
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={reportData?.scores?.[key] ?? ''}
                    onChange={(e) =>
                      setReportData({
                        ...reportData,
                        scores: {
                          ...(reportData?.scores ?? {}),
                          [key]: e.target.value === '' ? null : Number(e.target.value),
                        },
                      })
                    }
                    className="mt-1 h-7 w-full rounded border border-line bg-bg px-1.5 text-[11px] text-fg"
                  />
                </label>
              ))}
            </div>

            <div className="mt-2 grid grid-cols-2 gap-2">
              <label className="text-[10.5px] text-dim">
                该补（一行一条）
                <textarea
                  value={(reportData?.to_fix ?? []).join('\n')}
                  onChange={(e) =>
                    setReportData({ ...reportData, to_fix: e.target.value.split('\n').map((s: string) => s.trim()).filter(Boolean) })
                  }
                  rows={3}
                  className="mt-1 w-full resize-none rounded border border-line bg-bg p-1.5 text-[11px] text-fg"
                />
              </label>
              <label className="text-[10.5px] text-dim">
                做得好（一行一条）
                <textarea
                  value={(reportData?.did_well ?? []).join('\n')}
                  onChange={(e) =>
                    setReportData({ ...reportData, did_well: e.target.value.split('\n').map((s: string) => s.trim()).filter(Boolean) })
                  }
                  rows={3}
                  className="mt-1 w-full resize-none rounded border border-line bg-bg p-1.5 text-[11px] text-fg"
                />
              </label>
            </div>

            <div className="mt-1 space-y-1">
              {((reportData?.to_fix ?? []) as string[]).map((item) => (
                <div key={item} className="flex items-center gap-1.5 rounded border border-line/60 px-2 py-1">
                  <span className="min-w-0 flex-1 truncate text-[10.5px] text-fg2">{item}</span>
                  <button
                    type="button"
                    disabled={planned[item]}
                    onClick={() => void addToPlan(item)}
                    className="h-6 shrink-0 rounded border border-line px-2 text-[10px] text-fg2 hover:border-line2 hover:text-fg disabled:opacity-50"
                  >
                    {planned[item] ? '已进计划' : '→ 计划'}
                  </button>
                </div>
              ))}
            </div>

            <label className="mt-2 text-[10.5px] text-dim">
              复习点（一行一条）
              <textarea
                value={(reportData?.review_points ?? []).join('\n')}
                onChange={(e) =>
                  setReportData({ ...reportData, review_points: e.target.value.split('\n').map((s: string) => s.trim()).filter(Boolean) })
                }
                rows={2}
                className="mt-1 w-full resize-none rounded border border-line bg-bg p-1.5 text-[11px] text-fg"
              />
            </label>

            <label className="mt-2 text-[10.5px] text-dim">
              报告正文（可编辑）
              <textarea
                value={reportDraft}
                onChange={(e) => setReportDraft(e.target.value)}
                className="mt-1 min-h-[160px] w-full resize-y rounded-md border border-line bg-bg p-2 text-[12px] leading-6 text-fg outline-none"
              />
            </label>

            <div className="mt-3 flex justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setReportOpen(false)}
                className="h-7 rounded border border-line px-3 text-[11px] text-fg2 hover:border-line2"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!id) return
                  void (async () => {
                    // 改过就算半成品；手动选了晶体则保留
                    const next =
                      reportData?.stage === '原料' || !reportData?.stage
                        ? { ...(reportData ?? {}), stage: '半成品' }
                        : reportData
                    await api.updateInterviewReport(id, reportDraft, next)
                    setReportOpen(false)
                    await refresh()
                  })()
                }}
                className="h-7 rounded bg-accent px-3 text-[11px] font-medium text-white hover:brightness-110"
              >
                保存
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}

function MessageBubble({ message }: { message: InterviewMessage }) {
  const mine = message.role === 'user'
  return (
    <div className={`flex gap-2 ${mine ? 'flex-row-reverse' : ''}`}>
      <Avatar role={message.role} />
      <div
        className={`max-w-[80%] rounded-lg border px-3 py-2 text-[12px] leading-6 ${
          mine ? 'border-accent/30 bg-accent/10 text-fg' : 'border-line bg-panel text-fg'
        }`}
      >
        {message.kind === 'feedback' && message.score != null ? (
          <div className="mb-1 flex items-center gap-1.5">
            <span
              className={`rounded px-1.5 py-0.5 text-[10px] ${
                message.score >= 7 ? 'bg-ok/15 text-ok' : message.score >= 4 ? 'bg-warn/15 text-warn' : 'bg-danger/15 text-danger'
              }`}
            >
              得分 {message.score}/10
            </span>
          </div>
        ) : null}
        {mine ? (
          <p className="whitespace-pre-wrap">{message.content}</p>
        ) : (
          <MarkdownBody source={message.content} />
        )}
      </div>
    </div>
  )
}

function Avatar({ role }: { role: 'assistant' | 'user' }) {
  return (
    <div
      className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold ${
        role === 'assistant' ? 'bg-accent/15 text-accent-text' : 'bg-panel3 text-fg2'
      }`}
    >
      {role === 'assistant' ? 'AI' : '我'}
    </div>
  )
}
