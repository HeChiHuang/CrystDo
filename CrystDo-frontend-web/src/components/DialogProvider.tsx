import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { Button, Field, Modal, TextInput } from './ui'
import { cn } from '../lib/cn'

interface PromptOptions {
  title: string
  description?: string
  label?: string
  initial?: string
  placeholder?: string
  confirmText?: string
  /** 多行输入（写正文摘要 / 图标说明等） */
  multiline?: boolean
  /** 允许留空提交 */
  allowEmpty?: boolean
}

interface ConfirmOptions {
  title: string
  description?: string
  confirmText?: string
  danger?: boolean
}

interface DialogApi {
  prompt: (options: PromptOptions) => Promise<string | null>
  confirm: (options: ConfirmOptions) => Promise<boolean>
}

const DialogContext = createContext<DialogApi | null>(null)

type Pending =
  | { kind: 'prompt'; options: PromptOptions; resolve: (value: string | null) => void }
  | { kind: 'confirm'; options: ConfirmOptions; resolve: (value: boolean) => void }

export function DialogProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null)
  const [value, setValue] = useState('')

  const prompt = useCallback((options: PromptOptions) => {
    setValue(options.initial ?? '')
    return new Promise<string | null>((resolve) => {
      setPending({ kind: 'prompt', options, resolve })
    })
  }, [])

  const confirm = useCallback((options: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      setPending({ kind: 'confirm', options, resolve })
    })
  }, [])

  const close = useCallback(
    (result: string | null | boolean) => {
      if (!pending) return
      if (pending.kind === 'prompt') pending.resolve(result as string | null)
      else pending.resolve(Boolean(result))
      setPending(null)
    },
    [pending],
  )

  const submit = useCallback(() => {
    if (!pending || pending.kind !== 'prompt') return
    const trimmed = value.trim()
    if (!trimmed && !pending.options.allowEmpty) return
    close(trimmed)
  }, [pending, value, close])

  const api = useMemo<DialogApi>(() => ({ prompt, confirm }), [prompt, confirm])

  return (
    <DialogContext.Provider value={api}>
      {children}

      {pending?.kind === 'prompt' && (
        <Modal
          open
          title={pending.options.title}
          description={pending.options.description}
          onClose={() => close(null)}
          footer={
            <>
              <Button variant="ghost" onClick={() => close(null)}>
                取消
              </Button>
              <Button variant="primary" onClick={submit}>
                {pending.options.confirmText ?? '确定'}
              </Button>
            </>
          }
        >
          <Field label={pending.options.label ?? '内容'}>
            {pending.options.multiline ? (
              <textarea
                autoFocus
                rows={5}
                value={value}
                placeholder={pending.options.placeholder}
                onChange={(e) => setValue(e.target.value)}
                className={cn(
                  'w-full resize-y rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm text-ink outline-none',
                  'placeholder:text-muted/70 focus:border-accent',
                )}
              />
            ) : (
              <TextInput
                autoFocus
                value={value}
                placeholder={pending.options.placeholder}
                onChange={(e) => setValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    submit()
                  }
                }}
              />
            )}
          </Field>
        </Modal>
      )}

      {pending?.kind === 'confirm' && (
        <Modal
          open
          title={pending.options.title}
          description={pending.options.description}
          onClose={() => close(false)}
          width={420}
          footer={
            <>
              <Button variant="ghost" onClick={() => close(false)}>
                取消
              </Button>
              <Button
                variant={pending.options.danger ? 'danger' : 'primary'}
                className={pending.options.danger ? 'bg-danger-soft' : undefined}
                onClick={() => close(true)}
              >
                {pending.options.confirmText ?? '确定'}
              </Button>
            </>
          }
        />
      )}
    </DialogContext.Provider>
  )
}

export function useDialog(): DialogApi {
  const ctx = useContext(DialogContext)
  if (!ctx) throw new Error('useDialog 必须在 <DialogProvider> 内使用')
  return ctx
}
