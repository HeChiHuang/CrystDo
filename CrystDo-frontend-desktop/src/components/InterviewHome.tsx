import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import type { InterviewSession } from '../api/client'
import { InterviewSetup } from './InterviewSetup'
import { Icon } from './ui'

export default function InterviewHome() {
  const navigate = useNavigate()
  const [tab, setTab] = useState<'start' | 'history'>('start')
  const [setupOpen, setSetupOpen] = useState(false)
  const [sessions, setSessions] = useState<InterviewSession[]>([])
  const [error, setError] = useState('')

  useEffect(() => {
    if (tab !== 'history') return
    void (async () => {
      try {
        const res = await api.listInterviews()
        setSessions(res.sessions)
      } catch (err) {
        setError(err instanceof Error ? err.message : '加载失败')
      }
    })()
  }, [tab])

  return (
    <div className="flex h-full min-h-0 flex-col bg-bg">
      <header className="flex h-11 shrink-0 items-center gap-3 border-b border-line px-4">
        <button
          type="button"
          onClick={() => navigate('/')}
          aria-label="返回工作台"
          className="flex h-6 w-6 items-center justify-center rounded-md text-dim hover:bg-panel2 hover:text-fg"
        >
          <Icon name="arrowLeft" className="h-4 w-4" />
        </button>
        <span className="text-[13px] font-semibold text-fg">模拟面试</span>
        <div className="ml-4 flex items-center gap-1">
          {[
            { key: 'start', label: '开始面试' },
            { key: 'history', label: '面试记录' },
          ].map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key as 'start' | 'history')}
              className={`h-7 rounded-md px-3 text-[11.5px] ${
                tab === item.key ? 'bg-accent-soft text-accent-text' : 'text-dim hover:bg-panel2 hover:text-fg2'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
        {tab === 'start' ? (
          <div className="mx-auto max-w-[560px] rounded-xl border border-line bg-panel p-6">
            <p className="text-[13px] font-semibold text-fg">新建一场模拟面试</p>
            <p className="mt-1 text-[11px] leading-relaxed text-dim">
              选文档或简历笔记，面试官会按你的材料出题；不会的题随时点「不会，求解答」。
            </p>
            <button
              type="button"
              onClick={() => setSetupOpen(true)}
              className="mt-4 inline-flex h-8 items-center gap-1.5 rounded-md bg-accent px-3 text-[11.5px] font-medium text-white hover:brightness-110"
            >
              <Icon name="check" className="h-3.5 w-3.5" />
              开始面试
            </button>
          </div>
        ) : (
          <div className="mx-auto max-w-[760px]">
            {error ? <p className="mb-2 text-[11px] text-danger">{error}</p> : null}
            {sessions.length === 0 ? (
              <p className="rounded-xl border border-dashed border-line px-4 py-10 text-center text-[11.5px] text-dim">
                还没有面试记录
              </p>
            ) : (
              <div className="space-y-2">
                {sessions.map((session) => (
                  <button
                    key={session.id}
                    type="button"
                    onClick={() => navigate(`/interview/${session.id}`)}
                    className="flex w-full items-center gap-3 rounded-lg border border-line bg-panel px-3 py-2.5 text-left transition-colors hover:border-line2"
                  >
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent-soft text-accent-text">
                      <Icon name="file" className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12px] font-medium text-fg">{session.title}</span>
                      <span className="block text-[10.5px] text-dim">
                        {new Date(session.created_at).toLocaleString('zh-CN')} · {session.question_count} 题 ·{' '}
                        {session.difficulty}
                      </span>
                    </span>
                    <span className={`text-[10.5px] ${session.status === 'finished' ? 'text-ok' : 'text-warn'}`}>
                      {session.status === 'finished' ? '已结束' : '进行中'}
                    </span>
                    <span className="text-[11px] text-dim">{session.report ? '有报告' : '—'}</span>
                    <Icon name="chevronRight" className="h-3.5 w-3.5 text-dim" />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {setupOpen ? <InterviewSetup onClose={() => setSetupOpen(false)} /> : null}
    </div>
  )
}
