import { lazy, Suspense } from 'react'

/**
 * Markdown 渲染是整个应用最重的一块（react-markdown + remark-gfm + rehype-slug
 * + github-slugger，压缩前好几百 KB），但首页的目录列表根本用不到它。
 *
 * 按 `bundle-dynamic-imports`：拆成独立 chunk，用户点开某篇文档时才加载。
 */
const MarkdownBody = lazy(() => import('./MarkdownBody').then((m) => ({ default: m.MarkdownBody })))

/** 预热：鼠标移到文档行上时就开始下载 chunk，点进去时基本已经就绪（bundle-preload） */
export function preloadMarkdown() {
  void import('./MarkdownBody')
}

export function MarkdownView({ source }: { source: string }) {
  return (
    <Suspense
      fallback={
        <div className="md space-y-2" aria-busy="true">
          <div className="h-3.5 w-1/3 animate-pulse rounded bg-panel2" />
          <div className="h-3 w-full animate-pulse rounded bg-panel2" />
          <div className="h-3 w-5/6 animate-pulse rounded bg-panel2" />
        </div>
      }
    >
      <MarkdownBody source={source} />
    </Suspense>
  )
}
