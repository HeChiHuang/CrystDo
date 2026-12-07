import { useStore } from '../store/StoreContext'

/** 同步出问题时才出现的提示条：冲突 / 离线待同步 */
export function SyncBar() {
  const { syncStatus, pullFromServer, overwriteServer, syncNow } = useStore()

  if (syncStatus !== 'conflict' && syncStatus !== 'pending') return null

  const conflict = syncStatus === 'conflict'

  return (
    <div
      className={
        conflict
          ? 'flex h-9 shrink-0 items-center gap-3 border-b border-amber-300/60 bg-amber-50 px-3 text-[11.5px] text-amber-900'
          : 'flex h-9 shrink-0 items-center gap-3 border-b border-line bg-panel2 px-3 text-[11.5px] text-dim'
      }
    >
      <span>
        {conflict
          ? '服务端有更新的版本，本地还有未同步的修改。'
          : '当前离线：修改只存在本地，联网后会自动同步。'}
      </span>
      <div className="ml-auto flex items-center gap-1.5">
        {conflict ? (
          <>
            <button
              type="button"
              onClick={() => void pullFromServer()}
              className="h-6 rounded-md border border-amber-400/70 bg-white/70 px-2 text-[11px] text-amber-900 hover:bg-white"
            >
              拉取服务端
            </button>
            <button
              type="button"
              onClick={() => void overwriteServer()}
              className="h-6 rounded-md bg-amber-600 px-2 text-[11px] text-white hover:brightness-110"
            >
              用本地覆盖
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={syncNow}
            className="h-6 rounded-md border border-line bg-panel px-2 text-[11px] text-fg2 hover:border-line2 hover:text-fg"
          >
            重试同步
          </button>
        )}
      </div>
    </div>
  )
}
