import type { ResumeElement } from './resume'

export interface TextRun {
  char: string
  config: Record<string, string>
}

export interface TextParagraph {
  chars?: TextRun[]
  config?: Record<string, string>
}

export const FONT_OPTIONS: { label: string; value: string }[] = [
  { label: '微软雅黑', value: '"Microsoft YaHei", "PingFang SC", sans-serif' },
  { label: '宋体', value: 'SimSun, "Songti SC", serif' },
  { label: '黑体', value: 'SimHei, "Heiti SC", sans-serif' },
  { label: '楷体', value: 'KaiTi, "Kaiti SC", serif' },
  { label: 'Inter', value: 'Inter, -apple-system, sans-serif' },
  { label: 'Arial', value: 'Arial, Helvetica, sans-serif' },
]

export function parseData(el: ResumeElement): TextParagraph[] {
  const raw = el.attrs?.DATA
  if (!raw) return []
  try {
    const data = JSON.parse(raw)
    return Array.isArray(data) ? data : []
  } catch {
    return []
  }
}

export function readText(el: ResumeElement): string {
  return parseData(el)
    .map((p) => (p.chars ?? []).map((run) => run.char).join(''))
    .join('\n')
}

export function firstConfig(el: ResumeElement): Record<string, string> {
  const first = parseData(el)[0]?.chars?.[0]?.config ?? {}
  return {
    FAMILY: '"Microsoft YaHei", "PingFang SC", sans-serif',
    SIZE: '14',
    WEIGHT: 'normal',
    STYLE: 'normal',
    UNDERLINE: 'false',
    STRIKE_THROUGH: 'false',
    COLOR: '#1F2329',
    BACKGROUND: 'transparent',
    LINE_HEIGHT: '1.2',
    ...first,
  }
}

/** 纯文本 → DATA，保留基准样式 */
export function dataFromText(text: string, base: Record<string, string>): string {
  const lines = text.split('\n')
  return JSON.stringify(
    lines.map((line) => ({
      chars: [
        {
          char: line || ' ',
          config: {
            FAMILY: base.FAMILY,
            SIZE: base.SIZE,
            WEIGHT: base.WEIGHT,
            STYLE: base.STYLE,
            UNDERLINE: base.UNDERLINE,
            COLOR: base.COLOR,
            LINE_HEIGHT: base.LINE_HEIGHT,
          },
        },
      ],
      config: { LINE_HEIGHT: base.LINE_HEIGHT ?? '1.2' },
    })),
  )
}

/** 给所有 run 打补丁，返回新的 DATA */
export function patchData(el: ResumeElement, patch: Record<string, string>): string {
  const data = parseData(el)
  for (const paragraph of data) {
    for (const run of paragraph.chars ?? []) {
      run.config = { ...run.config, ...patch }
    }
    if (paragraph.config) {
      paragraph.config = { ...paragraph.config, ...(patch.LINE_HEIGHT ? { LINE_HEIGHT: patch.LINE_HEIGHT } : {}) }
    }
  }
  return JSON.stringify(data)
}
