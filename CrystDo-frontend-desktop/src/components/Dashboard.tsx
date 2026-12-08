import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import type { PlanItem } from '../api/client'
import { useStore } from '../store/StoreContext'
import { InterviewSetup } from './InterviewSetup'
import { Icon } from './ui'
import { relativeTime } from '../lib/format'
import type { TreeNode } from '../types'

interface DocEntry {
  id: string
  title: string
  sectionId: string
  sectionTitle: string
  updatedAt: number
}

export function localDateKey(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function flattenDocs(nodes: TreeNode[], sectionId: string, sectionTitle: string, acc: DocEntry[]) {
  for (const node of nodes) {
    if (node.type === 'folder') flattenDocs(node.children, sectionId, sectionTitle, acc)
    else acc.push({ id: node.id, title: node.title, sectionId, sectionTitle, updatedAt: node.updatedAt })
  }
}

function greeting(): string {
  const hour = new Date().getHours()
  if (hour < 6) return '夜深了'
  if (hour < 11) return '早上好'
  if (hour < 14) return '中午好'
  if (hour < 18) return '下午好'
  return '晚上好'
}

export function Dashboard() {
  const { data } = useStore()
  const navigate = useNavigate()
  const [plan, setPlan] = useState<PlanItem[]>([])
  const [interviewOpen, setInterviewOpen] = useState(false)
  const [bootstrapOpen, setBootstrapOpen] = useState(false)
  const [hasProvider, setHasProvider] = useState(true)

  useEffect(() => {
    if (data.sections.length === 0 && localStorage.getItem('crystdo.bootstrap.asked') !== '1') {
      setBootstrapOpen(true)
    }
  }, [data.sections.length])

  useEffect(() => {
    void (async () => {
      try {
        const res = await api.listProviders()
        setHasProvider(res.providers.length > 0)
      } catch {
        setHasProvider(true)
      }
    })()
  }, [])
  const today = localDateKey()

  const docs = useMemo(() => {
    const acc: DocEntry[] = []
    for (const section of data.sections) flattenDocs(section.children, section.id, section.title, acc)
    return acc
  }, [data.sections])

  const recent = useMemo(() => [...docs].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 5), [docs])
  const recentTitle = recent[0]?.title

  const loadPlan = useCallback(async () => {
    try {
      const res = await api.listPlan(today)
      setPlan(res.items)
    } catch {
      setPlan([])
    }
  }, [today])

  useEffect(() => {
    void loadPlan()
  }, [loadPlan])

  const toggle = async (item: PlanItem) => {
    setPlan((prev) => prev.map((p) => (p.id === item.id ? { ...p, done: !p.done } : p)))
    try {
      await api.updatePlan(item.id, { done: !item.done })
    } catch {
      void loadPlan()
    }
  }

  const done = plan.filter((p) => p.done).length
  const firstSection = data.sections[0]?.id

  return (
    <div className="h-full overflow-y-auto px-7 py-6">
      <div className="mx-auto max-w-[860px]">
        <p className="text-[11px] tracking-[0.12em] text-dim uppercase">工作台</p>
        <h1 className="mt-1 text-[22px] font-semibold text-fg">
          {greeting()}，{data.profile.name}
        </h1>
        <p className="mt-1 text-[12px] text-dim">
          今天 {plan.length} 项计划
          {plan.length > 0 ? `，完成 ${done} 项` : '，还没安排'}
          {recentTitle ? ` · 最近在读《${recentTitle}》` : ''}
        </p>

        {!hasProvider ? (
          <div className="mt-4 flex items-center gap-3 rounded-lg border border-warn/40 bg-warn/10 px-3 py-2">
            <Icon name="sparkle" className="h-3.5 w-3.5 shrink-0 text-warn" />
            <p className="min-w-0 flex-1 text-[11px] text-fg2">
              还没有配置模型。架构图、模拟面试、复习都要用你自己的模型 Key。
            </p>
            <button
              type="button"
              onClick={() => window.dispatchEvent(new Event('crystdo:open-settings'))}
              className="h-6 shrink-0 rounded border border-warn/40 px-2 text-[10.5px] text-warn hover:bg-warn/15"
            >
              去配置
            </button>
          </div>
        ) : null}

        <div className="mt-5 grid grid-cols-3 gap-3">
          <button
            type="button"
            onClick={() => firstSection && navigate(`/s/${firstSection}`)}
            className="group lift rounded-xl border border-[#06b6d4]/30 bg-[#06b6d4]/10 p-3.5 text-left backdrop-blur-md hover:border-[#06b6d4]/60"
          >
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#06b6d4] text-white">
                <Icon name="book" className="h-4 w-4" />
              </span>
              <span className="text-[12.5px] font-medium text-fg">学习库</span>
              <Icon name="chevronRight" className="ml-auto h-3.5 w-3.5 text-dim group-hover:text-fg2" />
            </div>
            <p className="mt-2.5 text-[11px] text-dim">
              {data.sections.length} 个分区 · {docs.length} 篇文档
            </p>
          </button>

          <button
            type="button"
            onClick={() => setInterviewOpen(true)}
            className="group lift rounded-xl border border-accent/30 bg-accent/10 p-3.5 text-left backdrop-blur-md transition-colors hover:border-accent/55"
          >
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-white">
                <Icon name="book" className="h-4 w-4" />
              </span>
              <span className="text-[12.5px] font-medium text-fg">模拟面试</span>
              <Icon name="chevronRight" className="ml-auto h-3.5 w-3.5 text-dim group-hover:text-fg2" />
            </div>
            <p className="mt-2.5 text-[11px] text-dim">AI 面试官 · 3 种风格</p>
          </button>

          <button
            type="button"
            onClick={() => navigate('/plan')}
            className="group lift rounded-xl border border-[#8b5cf6]/35 bg-[#8b5cf6]/10 p-3.5 text-left backdrop-blur-md hover:border-[#8b5cf6]/60"
          >
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#8b5cf6] text-white">
                <Icon name="calendar" className="h-4 w-4" />
              </span>
              <span className="text-[12.5px] font-medium text-fg">学习计划</span>
              <Icon name="chevronRight" className="ml-auto h-3.5 w-3.5 text-dim group-hover:text-fg2" />
            </div>
            <p className="mt-2.5 text-[11px] text-dim">
              今日 {done}/{plan.length}
            </p>
          </button>
        </div>

        <div className="mt-5 grid grid-cols-[1.15fr_1fr] gap-4">
          <section className="rounded-xl border border-line/80 bg-panel/70 p-4 backdrop-blur-md">
            <div className="mb-2 flex items-center">
              <h2 className="text-[12px] font-medium text-fg">最近学习</h2>
              <button
                type="button"
                onClick={() => firstSection && navigate(`/s/${firstSection}`)}
                className="ml-auto text-[10.5px] text-dim hover:text-fg2"
              >
                全部文档
              </button>
            </div>
            {recent.length === 0 ? (
              <p className="py-6 text-center text-[11px] text-dim">还没有文档，先导入一篇 Markdown 吧</p>
            ) : (
              <ul className="space-y-1">
                {recent.map((doc) => (
                  <li key={doc.id}>
                    <button
                      type="button"
                      onClick={() => navigate(`/s/${doc.sectionId}/d/${doc.id}`)}
                      className="flex w-full items-center gap-2 rounded-md px-1.5 py-1.5 text-left hover:bg-panel2"
                    >
                      <span className="min-w-0 flex-1 truncate text-[12px] text-fg">{doc.title}</span>
                      <span className="shrink-0 text-[10px] text-dim">{doc.sectionTitle}</span>
                      <span className="w-[52px] shrink-0 text-right text-[10px] text-dim">
                        {relativeTime(doc.updatedAt)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-xl border border-line/80 bg-panel/70 p-4 backdrop-blur-md">
            <div className="mb-2 flex items-center">
              <h2 className="text-[12px] font-medium text-fg">今日计划</h2>
              <span className="ml-2 text-[10px] text-dim">
                {done}/{plan.length}
              </span>
              <button
                type="button"
                onClick={() => navigate('/plan')}
                className="ml-auto text-[10.5px] text-dim hover:text-fg2"
              >
                去安排
              </button>
            </div>
            {plan.length === 0 ? (
              <div className="flex flex-col items-center py-6">
                <p className="text-[11px] text-dim">今天还没有计划</p>
                <button
                  type="button"
                  onClick={() => navigate('/plan')}
                  className="mt-2 h-7 rounded-md border border-line px-2.5 text-[11px] text-fg2 hover:border-line2 hover:text-fg"
                >
                  添加一项
                </button>
              </div>
            ) : (
              <ul className="space-y-1">
                {plan.slice(0, 6).map((item) => (
                  <li key={item.id} className="flex items-center gap-2 rounded-md px-1.5 py-1 hover:bg-panel2">
                    <button
                      type="button"
                      onClick={() => void toggle(item)}
                      aria-label={item.done ? '标记未完成' : '标记完成'}
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border text-white transition-colors ${
                        item.done ? 'border-accent bg-accent' : 'border-line2 bg-transparent'
                      }`}
                    >
                      {item.done ? <Icon name="check" className="h-2.5 w-2.5" strokeWidth={2.5} /> : null}
                    </button>
                    <span className={`min-w-0 flex-1 truncate text-[11.5px] ${item.done ? 'text-dim line-through' : 'text-fg'}`}>
                      {item.title}
                    </span>
                    {item.duration_min ? <span className="text-[10px] text-dim">{item.duration_min}m</span> : null}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      {interviewOpen ? <InterviewSetup onClose={() => setInterviewOpen(false)} /> : null}

      {bootstrapOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-6">
          <div className="w-full max-w-[440px] rounded-xl border border-line bg-panel p-4">
            <p className="text-[13px] font-semibold text-fg">先放点东西进来？</p>
            <p className="mt-1.5 text-[11px] leading-relaxed text-dim">
              可以导入 CrystDo 的产品与技术文档，看看阅读、搜索、架构图长什么样；也可以从空库开始，自己建分区。
            </p>
            <div className="mt-4 flex justify-end gap-1.5">
              <button
                type="button"
                onClick={() => {
                  localStorage.setItem('crystdo.bootstrap.asked', '1')
                  setBootstrapOpen(false)
                }}
                className="h-8 rounded-md border border-line px-3 text-[11px] text-fg2 hover:border-line2 hover:text-fg"
              >
                从空白开始
              </button>
              <button
                type="button"
                onClick={() => {
                  void (async () => {
                    try {
                      await api.bootstrapLibrary('author')
                      localStorage.setItem('crystdo.bootstrap.asked', '1')
                      window.location.reload()
                    } catch (err) {
                      localStorage.setItem('crystdo.bootstrap.asked', '1')
                      setBootstrapOpen(false)
                    }
                  })()
                }}
                className="h-8 rounded-md bg-accent px-3 text-[11px] font-medium text-white hover:brightness-110"
              >
                导入文档
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
