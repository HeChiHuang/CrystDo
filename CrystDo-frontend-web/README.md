# CrystDo 网页版（已搁置）

> 现在的主线是 Windows 客户端：[`../frontend-desktop`](../frontend-desktop)。这个网页版保留着，暂时不继续开发。

一个自用的学习库：左侧是个人资料 + 可编辑分区，主界面是无限层目录树，点进去是 Markdown 阅读页（带右侧大纲）。

**当前版本是纯前端**：所有数据存在浏览器的 localStorage 里，没有后端、不需要登录。

## 跑起来

```bash
cd C:\CrystDo\frontend-web
npm install        # 第一次
npm run dev        # http://localhost:5183
```

其他命令：

```bash
npm run build      # 类型检查 + 打包到 dist/
npm run preview    # 预览打包结果
```

## 界面和你该改的文件

| 界面上看到的东西 | 代码位置 |
| --- | --- |
| 整个应用骨架、路由表 | `src/App.tsx` |
| 左侧头像 / 昵称 / 签名 / 分区列表 | `src/components/Sidebar.tsx` |
| 个人资料弹窗 | `src/components/ProfileDialog.tsx` |
| 主界面目录卡片、标签筛选 | `src/components/BrowsePage.tsx` |
| 文档阅读页（正文 + 大纲 + 编辑） | `src/components/DocPage.tsx` |
| 顶部搜索（Ctrl/⌘ + K）、导入导出 | `src/components/SearchDialog.tsx`、`src/components/TopBar.tsx` |
| 所有增删改操作 | `src/store/StoreContext.tsx` |
| 读写 localStorage、导入校验 | `src/store/storage.ts` |
| 首屏示例数据 | `src/seed/`（14 个真实 Markdown 文件） |
| 配色、Markdown 排版 | `src/index.css` |

## 数据长什么样

整个应用的状态就是一个 JSON：

```ts
{
  profile: { name, handle, bio, avatar },
  sections: [                       // 左侧分区
    {
      id, title, icon,
      children: [                   // 无限层树：folder 和 doc 混在一起
        { id, type: 'folder', title, children: [...] },
        { id, type: 'doc', title, tags: [], progress: 'unread' | 'reading' | 'mastered', updatedAt }
      ]
    }
  ],
  contents: { docId: "markdown 正文" }   // 正文单独存，改正文不动树
}
```

- **存在哪**：`localStorage["hl.data.v1"]`，刷新/关浏览器都还在。
- **备份**：右上角 `⋯` → 导出 JSON / 导入 JSON。
- **重置**：同一个菜单里，会覆盖回示例数据。

## 已经能做什么

- 左侧分区：新建 / 重命名 / 换图标 / 上移下移 / 删除，默认五个（算法、八股、实习、项目、AI 对话）
- 目录树：无限层嵌套，目录和文档都能增删改名、上下移、点进去
- 文档页：Markdown 渲染（表格、代码块、任务列表）、右侧大纲跟随滚动高亮、阅读进度三档、标签增删
- 编辑：点「编辑」左右分栏，左边源码右边实时预览，`Ctrl/⌘ + S` 保存
- 搜索：`Ctrl/⌘ + K`，按标题和标签全局搜
- 标签筛选：在当前分区里点标签，平铺出所有带这个标签的文档
- **导入自己已有的 `.md` 文件**：在任意目录点「导入 .md」，多选，标题自动取文件里的一级标题
- 亮 / 暗主题切换（也可以用 `?theme=light` 临时指定）

## 还没做（下一步的入口）

| 要做的事 | 建议从哪下手 |
| --- | --- |
| 真正的文件上传（docx / pdf 解析） | 加 `POST /api/upload`，后端解析后返回 Markdown，前端调 `addDoc` + `setContent` |
| 接后端、多端同步 | 只改 `src/store/storage.ts` 里的 `loadData` / `saveData` 两个函数，换成接口调用；其余组件不用动 |
| 拖拽排序、拖拽移动目录 | 现在只有上移/下移按钮，可以引入 `@dnd-kit/core` |
| 全文搜索（正文级） | 现在只搜标题和标签；正文在 `contents` 里，建个倒排索引即可 |
| 卡片式逐张学习、复习提醒 | 参考 `src/seed/` 里卡片类文档的结构 |

## 环境备忘（踩过的坑）

- **npm 缓存已回默认位置**（`%LOCALAPPDATA%\npm-cache`），不再往工作区塞。
- **`lightningcss-win32-x64-msvc` 要单独装**：Tailwind v4 依赖它的原生二进制，`npm install` 时可选依赖没装上会导致 build 报 `Cannot find module '../lightningcss...node'`。已经装好并写进 devDependencies。

## 技术栈

React 19 · TypeScript · Vite · Tailwind CSS v4 · React Router 7 · react-markdown + remark-gfm + rehype-slug · github-slugger

没有用 UI 组件库：按钮、弹窗、下拉菜单都在 `src/components/ui.tsx` 里手写，不到 400 行，改起来没有黑盒。
