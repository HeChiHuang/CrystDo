/** 拼 className 的小工具：过滤掉 false / null / undefined */
export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ')
}
