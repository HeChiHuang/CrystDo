/**
 * 模型输出的 archify candidate 经常踩布局规则（边界包含、列越界、悬空连线）。
 * 渲染前做一层确定性清洗：能自动修的修掉，修不了的丢掉，避免整张图渲染失败。
 */

const COMPONENT_TYPES = new Set(['frontend', 'backend', 'database', 'cloud', 'security', 'messagebus', 'external'])
const VARIANTS = new Set(['default', 'emphasis', 'security', 'dashed'])
const DOTS = new Set(['cyan', 'emerald', 'violet', 'amber', 'rose', 'orange', 'slate'])

interface RawComponent {
  id?: unknown
  type?: unknown
  label?: unknown
  sublabel?: unknown
  tag?: unknown
  row?: unknown
  col?: unknown
}

export function sanitizeCandidate(input: unknown): unknown {
  if (!input || typeof input !== 'object') throw new Error('模型返回的不是对象')
  const spec = input as Record<string, unknown>

  const layout = (spec.layout ?? {}) as Record<string, unknown>
  const cols = Math.min(6, Math.max(1, Number(layout.cols) || 4))

  const rawComponents = Array.isArray(spec.components) ? (spec.components as RawComponent[]) : []
  const seen = new Set<string>()
  const components = []

  for (const raw of rawComponents) {
    const id = typeof raw.id === 'string' ? raw.id.trim() : ''
    if (!/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(id) || seen.has(id)) continue
    seen.add(id)

    const row = Math.max(0, Math.min(12, Math.floor(Number(raw.row) || 0)))
    const col = Math.max(0, Math.min(cols - 1, Math.floor(Number(raw.col) || 0)))
    const type = typeof raw.type === 'string' && COMPONENT_TYPES.has(raw.type) ? raw.type : 'external'
    const label = typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim().slice(0, 24) : id
    const sublabel = typeof raw.sublabel === 'string' ? raw.sublabel.trim().slice(0, 24) : undefined
    const tag = typeof raw.tag === 'string' ? raw.tag.trim().slice(0, 16) : undefined

    components.push({ id, type, label, sublabel, tag, row, col })
  }

  if (components.length < 3) throw new Error(`可用组件太少（${components.length} 个）`)

  const connections = []
  const rawConnections = Array.isArray(spec.connections) ? spec.connections : []
  const connSeen = new Set<string>()
  for (const raw of rawConnections) {
    const conn = raw as Record<string, unknown>
    const from = typeof conn.from === 'string' ? conn.from : ''
    const to = typeof conn.to === 'string' ? conn.to : ''
    if (!seen.has(from) || !seen.has(to) || from === to) continue
    const key = `${from}->${to}`
    if (connSeen.has(key)) continue
    connSeen.add(key)
    const variant = typeof conn.variant === 'string' && VARIANTS.has(conn.variant) ? conn.variant : 'default'
    // 连线标签会触发 archify 的「标签间距」校验（两端节点要留出几十像素），
    // 模型很难一次排对；v1 先不输出连线文字，语义放到节点和 cards 里。
    connections.push({ from, to, variant })
  }

  // 边界（region / security-group）的包含规则很严，模型很难一次画对；
  // v1 直接不输出边界，图仍然能读。
  const cards = []
  const rawCards = Array.isArray(spec.cards) ? spec.cards.slice(0, 3) : []
  for (const raw of rawCards) {
    const card = raw as Record<string, unknown>
    const title = typeof card.title === 'string' ? card.title.trim().slice(0, 20) : ''
    const items = Array.isArray(card.items) ? card.items.filter((item): item is string => typeof item === 'string').slice(0, 5) : []
    if (!title || items.length === 0) continue
    const dot = typeof card.dot === 'string' && DOTS.has(card.dot) ? card.dot : 'slate'
    cards.push({ dot, title, items })
  }

  const meta = (spec.meta ?? {}) as Record<string, unknown>
  const title = typeof meta.title === 'string' && meta.title.trim() ? meta.title.trim().slice(0, 60) : '架构图'

  return {
    schema_version: 1,
    diagram_type: 'architecture',
    meta: { title, output: 'diagram.html', locale: 'zh-CN', quality_profile: 'showcase' },
    layout: { mode: 'grid', cols },
    components,
    connections,
    cards: cards.length > 0 ? cards : undefined,
  }
}
