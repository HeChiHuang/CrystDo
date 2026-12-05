let counter = 0

/** 短 id：时间戳 + 计数 + 随机，够本地单机用，无需 uuid 依赖 */
export function newId(prefix = 'n'): string {
  counter = (counter + 1) % 100000
  return `${prefix}_${Date.now().toString(36)}${counter.toString(36)}${Math.random().toString(36).slice(2, 6)}`
}
