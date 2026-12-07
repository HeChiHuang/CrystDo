import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import { useStore } from '../store/StoreContext'
import { Avatar } from './Avatar'
import { localDateKey } from './Dashboard'

/** 进应用一次：右上角滑入一张 IM 风格的小卡片 */
let shownThisRun = false

export function WelcomeToast() {
  const { data } = useStore()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [summary, setSummary] = useState('')

  useEffect(() => {
    if (shownThisRun) return
    shownThisRun = true

    const timer = setTimeout(() => {
      void (async () => {
        let text = '今天也要加油'
        try {
          const res = await api.listPlan(localDateKey())
          const done = res.items.filter((item) => item.done).length
          text =
            res.items.length === 0
              ? '今天还没有安排计划，去列两件想做的事？'
              : `今天 ${res.items.length} 项计划，完成 ${done} 项`
        } catch {
          // 没登录/后端没起时给个通用文案
        }
        setSummary(text)
        setOpen(true)
      })()
    }, 900)

    return () => clearTimeout(timer)
  }, [])

  useEffect(() => {
    if (!open) return
    const timer = setTimeout(() => setOpen(false), 8000)
    return () => clearTimeout(timer)
  }, [open])

  if (!open) return null

  return (
    <div className="welcome-toast fixed top-12 right-4 z-40 w-[300px] rounded-xl border border-line bg-panel p-3 shadow-xl">
      <div className="flex items-start gap-2.5">
        <Avatar profile={data.profile} size={30} />
        <div className="min-w-0 flex-1">
          <p className="text-[12px] font-medium text-fg">欢迎回来，{data.profile.name}</p>
          <p className="mt-0.5 text-[10.5px] leading-relaxed text-dim">{summary}</p>
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="关闭"
          className="text-[13px] leading-none text-dim hover:text-fg"
        >
          ×
        </button>
      </div>
      <div className="mt-2.5 flex justify-end">
        <button
          type="button"
          onClick={() => {
            setOpen(false)
            navigate('/plan')
          }}
          className="h-6 rounded-md bg-accent px-2.5 text-[10.5px] font-medium text-white hover:brightness-110"
        >
          去看看
        </button>
      </div>
    </div>
  )
}
