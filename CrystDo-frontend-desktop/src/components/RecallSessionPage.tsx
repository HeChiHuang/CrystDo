import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api } from '../api/client'
import type { RecallMessage, RecallSession } from '../api/client'
import { MarkdownBody } from './MarkdownBody'
import { Icon } from './ui'

const MASTERY = [
  { value: 0, label: '☆☆☆ 没说出来' },
  { value: 1, label: '★☆☆ 看得懂' },
  { value: 2, label: '★★☆ 能说主干' },
  { value: 3, label: '★★★ 扛得住追问' },
]

interface Corrections {
  corrections?: { original?: string; problem?: string; correct?: string; source?: string }[]
  missing?: string[]
  oral_short?: string
  oral_long?: string
  followups?: { question?: string; expected?: string }[]
}

function parseCorrections(content: string): Corrections | null {
  try {
    const data = JSON.parse(content)
    if (data && typeof data === 'object' && !data.parse_error) return data as Corrections
    return null
  } catch {
    return null
  }
}

export default function RecallSessionPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const [session, setSession] = useState<RecallSession | null>(null)
  const [busy, setBusy] = useState(false)
  const [streamText, setStreamText] = useState('')
  const [input, setInput] = useState('')
  const [error, setError] = useState('')
  const [roundDone, setRoundDone] = useState(false)

  const load = async () => {
    if (!id) return
    try {
      const res = await api.getRecallSession(id)
      setSession(res.session)
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载失败')
    }
  }

  useEffect(() => {
    void load()
  }, [id])

  const run = async (call: (onDelta: (text: string) => void) => Promise<string>) => {
    setBusy(true)
    setError('')
    setStreamText('')
    try {
      await call((text) => setStreamText((prev) => prev + text))
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : '请求失败')
    } finally {
      setBusy(false)
      setStreamText('')
    }
  }

  const messages: RecallMessage[] = session?.messages ?? []
  const lastQuestion = [...messages].reverse().find((m) => m.kind === 'question')
  const lastCorrection = [...messages].reverse().find((m) => m.kind === 'correction')
  const lastOriginal = [...messages].reverse().find((m) => m.kind === 'original')
  const currentMessages = lastQuestion
    ? messages.slice(messages.indexOf(lastQuestion)).filter((m) => m.id !== lastQuestion.id)
    : []
  const corrections = lastCorrection ? parseCorrections(lastCorrection.content) : null

  const ask = () => {
    if (!id) return
    setRoundDone(false)
    void run((onDelta) => api.recallAsk(id, onDelta))
  }

  const answer = () => {
    if (!id || !input.trim()) return
    const content = input.trim()
    setInput('')
    void run((onDelta) => api.recallAnswer(id, content, onDelta))
  }

  const mastery = async (value: number) => {
    if (!id) return
    setBusy(true)
    try {
      await api.recallMastery(id, value)
      await load()
      setRoundDone(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-bg">
      <header className="flex h-11 shrink-0 items-center gap-2 border-b border-line px-4">
        <button
          type="button"
          onClick={() => navigate('/recall')}
          aria-label="返回复习"
          className="flex h-6 w-6 items-center justify-center rounded-md text-dim hover:bg-panel2 hover:text-fg"
        >
          <Icon name="arrowLeft" className="h-4 w-4" />
        </button>
        <span className="text-[12.5px] font-semibold text-fg">复习练习</span>
        {session?.question ? (
          <>
            <span className="rounded border border-line px-1.5 py-0.5 text-[10px] text-fg2">{session.question.code}</span>
            <span className="text-[10.5px] text-dim">{session.question.module}</span>
          </>
        ) : null}
        <span className="ml-auto text-[10.5px] text-dim">
          {session ? `追问深度 ${session.depth}/3` : ''}
        </span>
      </header>

      {error ? <p className="px-4 pt-2 text-[11px] text-danger">{error}</p> : null}

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        <div className="mx-auto flex max-w-[820px] flex-col gap-3">
          {session?.question ? (
            <div className="rounded-lg border border-line bg-panel px-3 py-2">
              <p className="text-[10px] text-dim">本题考察</p>
              <p className="mt-0.5 text-[11.5px] leading-relaxed text-fg2">{session.question.points}</p>
              {session.question.guide_path ? (
                <p className="mt-1 text-[10px] text-dim">去哪查：JavaGuide · {session.question.guide_path}</p>
              ) : null}
            </div>
          ) : null}

          {!lastQuestion && !busy ? (
            <button
              type="button"
              onClick={ask}
              className="mx-auto h-9 rounded-md bg-accent px-4 text-[12px] font-medium text-white hover:brightness-110"
            >
              出题
            </button>
          ) : null}

          {lastQuestion ? (
            <div className="rounded-lg border border-line bg-panel px-3 py-2 text-[12px] leading-6 text-fg">
              <MarkdownBody source={lastQuestion.content} />
            </div>
          ) : null}

          {currentMessages.map((message) =>
            message.kind === 'original' ? (
              <div key={message.id} className="ml-auto max-w-[80%] rounded-lg border border-accent/30 bg-accent/10 px-3 py-2">
                <p className="mb-1 text-[9.5px] text-dim">我的原话（一字未改）</p>
                <p className="whitespace-pre-wrap text-[12px] leading-6 text-fg">{message.content}</p>
              </div>
            ) : null,
          )}

          {streamText ? (
            <div className="rounded-lg border border-line bg-panel px-3 py-2 text-[12px] leading-6 text-fg">
              <MarkdownBody source={streamText} />
            </div>
          ) : null}

          {corrections ? (
            <div className="space-y-3 rounded-lg border border-line bg-panel px-3 py-3">
              {corrections.corrections && corrections.corrections.length > 0 ? (
                <div>
                  <p className="mb-1.5 text-[11px] font-semibold text-fg">纠错</p>
                  <div className="overflow-x-auto">
                    <table className="w-full text-[11px]">
                      <thead>
                        <tr className="text-left text-dim">
                          <th className="py-1 pr-2">原话</th>
                          <th className="py-1 pr-2">问题</th>
                          <th className="py-1 pr-2">正确说法</th>
                          <th className="py-1">来源</th>
                        </tr>
                      </thead>
                      <tbody>
                        {corrections.corrections.map((row, index) => (
                          <tr key={index} className="border-t border-line/60 align-top text-fg2">
                            <td className="py-1 pr-2">{row.original}</td>
                            <td className="py-1 pr-2 text-danger">{row.problem}</td>
                            <td className="py-1 pr-2 text-fg">{row.correct}</td>
                            <td className="py-1 text-dim">{row.source}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : null}

              {corrections.missing && corrections.missing.length > 0 ? (
                <div>
                  <p className="text-[11px] font-semibold text-fg">漏了什么</p>
                  <ul className="mt-1 list-disc pl-4 text-[11px] leading-5 text-fg2">
                    {corrections.missing.map((item, index) => (
                      <li key={index}>{item}</li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {corrections.oral_short ? (
                <div>
                  <p className="text-[11px] font-semibold text-fg">30 秒版</p>
                  <p className="mt-1 whitespace-pre-wrap text-[11.5px] leading-6 text-fg2">{corrections.oral_short}</p>
                </div>
              ) : null}

              {corrections.oral_long ? (
                <div>
                  <p className="text-[11px] font-semibold text-fg">展开版</p>
                  <div className="mt-1 text-[11.5px] leading-6 text-fg2">
                    <MarkdownBody source={corrections.oral_long} />
                  </div>
                </div>
              ) : null}

              {corrections.followups && corrections.followups.length > 0 ? (
                <div>
                  <p className="text-[11px] font-semibold text-fg">追问</p>
                  <ol className="mt-1 list-decimal space-y-1 pl-4 text-[11px] leading-5 text-fg2">
                    {corrections.followups.map((item, index) => (
                      <li key={index}>
                        {item.question}
                        {item.expected ? <span className="text-dim">（答到：{item.expected}）</span> : null}
                      </li>
                    ))}
                  </ol>
                </div>
              ) : null}
            </div>
          ) : lastCorrection ? (
            <div className="rounded-lg border border-line bg-panel px-3 py-2 text-[12px] leading-6 text-fg">
              <MarkdownBody source={lastCorrection.content} />
            </div>
          ) : null}

          {lastCorrection && !roundDone && !busy ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10.5px] text-dim">这道题定档：</span>
              {MASTERY.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => void mastery(item.value)}
                  className="h-7 rounded border border-line px-2 text-[10.5px] text-fg2 hover:border-line2 hover:text-fg"
                >
                  {item.label}
                </button>
              ))}
            </div>
          ) : null}

          {roundDone ? (
            <button
              type="button"
              onClick={ask}
              className="mx-auto h-9 rounded-md bg-accent px-4 text-[12px] font-medium text-white hover:brightness-110"
            >
              下一题
            </button>
          ) : null}

          {lastOriginal ? null : null}
        </div>
      </div>

      {lastQuestion && !lastCorrection ? (
        <div className="shrink-0 border-t border-line p-3">
          <div className="mx-auto flex max-w-[820px] items-end gap-2 rounded-xl border border-line bg-panel p-2">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              rows={3}
              placeholder="合上资料，用自己的话讲一遍…（Enter 发送，Shift+Enter 换行）"
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  answer()
                }
              }}
              className="max-h-[160px] flex-1 resize-none bg-transparent px-1.5 py-1 text-[12.5px] leading-6 text-fg outline-none placeholder:text-dim"
            />
            <button
              type="button"
              onClick={answer}
              disabled={busy || !input.trim()}
              className="mb-0.5 flex h-8 w-8 items-center justify-center rounded-full bg-accent text-white disabled:opacity-40"
              aria-label="说完了"
            >
              <Icon name="arrowUp" className="h-4 w-4" />
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
