export interface ResumeElement {
  id: string
  key: 'text' | 'rect'
  x: number
  y: number
  z: number
  width: number
  height: number
  attrs: Record<string, string>
  children: string[]
}

export interface ResumeDoc {
  x: number
  y: number
  width: number
  height: number
  deltaSetLike: Record<string, ResumeElement | { children: string[] }>
}

export const PAGE_WIDTH = 794
export const PAGE_HEIGHT = 1722

const DEFAULT_CONFIG = { SIZE: '13', COLOR: '#1F2329', WEIGHT: 'normal', LINE_HEIGHT: '1.2' }

export function parseResume(json: string): ResumeDoc | null {
  try {
    const doc = JSON.parse(json) as ResumeDoc
    if (!doc || typeof doc !== 'object' || !doc.deltaSetLike) return null
    return doc
  } catch {
    return null
  }
}

export function rootIds(doc: ResumeDoc): string[] {
  const root = doc.deltaSetLike.ROOT as { children?: string[] } | undefined
  return root?.children ?? []
}

export function elements(doc: ResumeDoc): ResumeElement[] {
  return rootIds(doc)
    .map((id) => doc.deltaSetLike[id])
    .filter((el): el is ResumeElement => Boolean(el && 'key' in el))
}

export function getElement(doc: ResumeDoc, id: string): ResumeElement | undefined {
  const el = doc.deltaSetLike[id]
  return el && 'key' in el ? el : undefined
}

interface Run {
  char: string
  config: Record<string, string>
}

/** 把 DATA（CanvasEditor 的富文本结构）拼成纯文本 */
export function textOf(el: ResumeElement): string {
  const raw = el.attrs?.DATA
  if (!raw) return ''
  try {
    const paragraphs = JSON.parse(raw) as { chars?: Run[]; config?: Record<string, string> }[]
    if (!Array.isArray(paragraphs)) return ''
    return paragraphs
      .map((p) => (p.chars ?? []).map((run) => run.char).join(''))
      .join('\n')
  } catch {
    return ''
  }
}

/** 用第一个字符的样式重建 DATA，保留字号/颜色/粗细 */
export function setText(el: ResumeElement, text: string): void {
  const raw = el.attrs?.DATA
  let base: Record<string, string> = { ...DEFAULT_CONFIG }
  try {
    const paragraphs = raw ? (JSON.parse(raw) as { chars?: Run[]; config?: Record<string, string> }[]) : []
    const first = paragraphs?.[0]?.chars?.[0]?.config ?? paragraphs?.[0]?.config ?? {}
    base = { ...DEFAULT_CONFIG, ...first }
  } catch {
    // 用默认样式
  }

  const lines = text.split('\n')
  const data = lines.map((line) => ({
    chars: line
      ? [{ char: line, config: { SIZE: base.SIZE, COLOR: base.COLOR, WEIGHT: base.WEIGHT } }]
      : [{ char: ' ', config: { SIZE: base.SIZE, COLOR: base.COLOR, WEIGHT: base.WEIGHT } }],
    config: { LINE_HEIGHT: base.LINE_HEIGHT ?? '1.2' },
  }))
  el.attrs = { ...el.attrs, DATA: JSON.stringify(data) }
}

export function textStyle(el: ResumeElement): { size: number; color: string; weight: string; lineHeight: number } {
  const raw = el.attrs?.DATA
  let size = Number(DEFAULT_CONFIG.SIZE)
  let color = DEFAULT_CONFIG.COLOR
  let weight = '400'
  let lineHeight = 1.2
  try {
    const paragraphs = raw ? (JSON.parse(raw) as { chars?: Run[]; config?: Record<string, string> }[]) : []
    const first = paragraphs?.[0]?.chars?.[0]?.config
    if (first) {
      if (first.SIZE) size = Number(first.SIZE)
      if (first.COLOR) color = first.COLOR
      if (first.WEIGHT) weight = first.WEIGHT === 'bold' ? '700' : first.WEIGHT
    }
    const lh = paragraphs?.[0]?.config?.LINE_HEIGHT
    if (lh) lineHeight = Number(lh)
  } catch {
    // 默认值
  }
  return { size, color, weight, lineHeight }
}

let counter = 0

function newId(): string {
  counter += 1
  return `bd${Date.now().toString(36)}${counter.toString(36)}`
}

export function addText(doc: ResumeDoc, text = '新文本', x = 200, y = 200): ResumeElement {
  const el: ResumeElement = {
    id: newId(),
    key: 'text',
    x,
    y,
    z: 0,
    width: 240,
    height: 28,
    attrs: {},
    children: [],
  }
  setText(el, text)
  ;(doc.deltaSetLike.ROOT as { children: string[] }).children.push(el.id)
  doc.deltaSetLike[el.id] = el
  return el
}

export function addLine(doc: ResumeDoc, x = 185, y = 300, width = 744): ResumeElement {
  const el: ResumeElement = {
    id: newId(),
    key: 'rect',
    x,
    y,
    z: 0,
    width,
    height: 7,
    attrs: {
      L: 'false',
      R: 'false',
      T: 'false',
      B: 'true',
      'border-color': '#FF0000',
      'fill-color': '#FFFFFF00',
      'border-width': '2',
    },
    children: [],
  }
  ;(doc.deltaSetLike.ROOT as { children: string[] }).children.push(el.id)
  doc.deltaSetLike[el.id] = el
  return el
}

export function removeElement(doc: ResumeDoc, id: string): void {
  const root = doc.deltaSetLike.ROOT as { children: string[] }
  root.children = root.children.filter((child) => child !== id)
  delete doc.deltaSetLike[id]
}

export function blankResume(name: string): ResumeDoc {
  const doc: ResumeDoc = {
    x: 160,
    y: 30,
    width: PAGE_WIDTH,
    height: PAGE_HEIGHT,
    deltaSetLike: { ROOT: { children: [] } } as ResumeDoc['deltaSetLike'],
  }
  addText(doc, name, 60, 60).attrs = {}
  const title = elements(doc)[0]
  if (title) {
    title.width = 300
    title.height = 36
    title.attrs = {
      DATA: JSON.stringify([
        {
          chars: [{ char: name, config: { SIZE: '24', WEIGHT: 'bold', COLOR: '#1F2329' } }],
          config: { LINE_HEIGHT: '1.2' },
        },
      ]),
      ORIGIN_DATA: '',
    }
  }
  return doc
}
