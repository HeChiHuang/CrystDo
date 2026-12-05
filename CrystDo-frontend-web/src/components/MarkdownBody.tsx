import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import rehypeSlug from 'rehype-slug'

/**
 * Markdown 渲染。
 * - remark-gfm：表格 / 任务列表 / 删除线
 * - rehype-slug：给标题加 id，右侧大纲靠它跳转（与 lib/md.ts 用同一套 slug 规则）
 */
export function MarkdownBody({ source }: { source: string }) {
  return (
    <div className="md">
      <Markdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeSlug]}
        components={{
          a: (props) => (
            <a href={props.href} target="_blank" rel="noreferrer noopener">
              {props.children}
            </a>
          ),
          img: (props) => <img src={props.src} alt={props.alt ?? ''} loading="lazy" />,
        }}
      >
        {source}
      </Markdown>
    </div>
  )
}
