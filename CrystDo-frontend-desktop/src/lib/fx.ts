export type FxLevel = 'off' | 'soft' | 'full'

const KEY = 'crystdo.fx'
const EVENT = 'crystdo:fx'

export function getFxLevel(): FxLevel {
  const value = localStorage.getItem(KEY)
  return value === 'soft' || value === 'full' ? value : 'off'
}

export function applyFx(level: FxLevel): void {
  const root = document.documentElement
  if (level === 'off') delete root.dataset.fx
  else root.dataset.fx = level
}

export function setFxLevel(level: FxLevel): void {
  localStorage.setItem(KEY, level)
  applyFx(level)
  window.dispatchEvent(new Event(EVENT))
}

export function subscribeFx(listener: (level: FxLevel) => void): () => void {
  const handler = () => listener(getFxLevel())
  window.addEventListener(EVENT, handler)
  return () => window.removeEventListener(EVENT, handler)
}
