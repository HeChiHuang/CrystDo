import { useState } from 'react'
import { useStore } from '../store/StoreContext'
import { Avatar } from './Avatar'
import { Button, Field, Modal, TextInput } from './ui'

/** 个人资料编辑弹窗：头像 / 昵称 / ID / 签名。打开时挂载、关闭即卸载，状态天然是新的。 */
export function ProfileDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data, updateProfile } = useStore()
  const [draft, setDraft] = useState(data.profile)

  const save = () => {
    updateProfile({
      name: draft.name.trim() || '我',
      handle: draft.handle.trim(),
      bio: draft.bio.trim(),
      avatar: draft.avatar.trim(),
    })
    onClose()
  }

  return (
    <Modal
      open={open}
      title="编辑个人资料"
      description="只存在你自己的浏览器里，不会上传到任何服务器。"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            取消
          </Button>
          <Button variant="primary" onClick={save}>
            保存
          </Button>
        </>
      }
    >
      <div className="mb-4 flex items-center gap-3 rounded-xl border border-line bg-surface-2 p-3">
        <Avatar profile={draft} size={52} />
        <div className="min-w-0">
          <div className="truncate text-sm font-medium text-ink">{draft.name || '还没有名字'}</div>
          <div className="truncate text-xs text-muted">@{draft.handle || 'handle'}</div>
        </div>
      </div>

      <Field label="昵称">
        <TextInput
          value={draft.name}
          maxLength={20}
          placeholder="黄福"
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
        />
      </Field>

      <Field label="ID / 账号" hint="显示在头像下方，可以随便填">
        <TextInput
          value={draft.handle}
          maxLength={30}
          placeholder="huangfu"
          onChange={(e) => setDraft({ ...draft, handle: e.target.value })}
        />
      </Field>

      <Field label="签名">
        <TextInput
          value={draft.bio}
          maxLength={60}
          placeholder="把踩过的坑写成能复用的东西"
          onChange={(e) => setDraft({ ...draft, bio: e.target.value })}
        />
      </Field>

      <Field label="头像图片地址" hint="留空则用名字首字生成渐变色头像">
        <TextInput
          value={draft.avatar}
          placeholder="https://..."
          onChange={(e) => setDraft({ ...draft, avatar: e.target.value })}
        />
      </Field>
    </Modal>
  )
}
