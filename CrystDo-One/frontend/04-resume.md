# 简历模块

## 现状（2026-12-07）

| 部分 | 状态 |
| --- | --- |
| 后端 | ✅ `resumes` 表 + `/api/v1/resumes` CRUD 已建好（迁移 0006），**暂时保留、前端不接** |
| 前端存储 | 本地优先：`data/resumes/*.json`，不走服务端 |
| 编辑器 | 集成 [CanvasEditor](https://github.com/WindrunnerMax/CanvasEditor)（MIT）的 core，不用它的 React demo UI |
| 导出 | 一页 PDF（Electron `printToPDF`，A4、无边距、打印背景） |
| 阶段 | spike 验证中 |

## 为什么不用自己写

前端曾有一版自研的 DOM 绝对定位编辑器，能做拖拽/改字，但缺少：

- 富文本（同一段里不同字号/颜色）
- 图片与 SVG
- 撤销重做、复制粘贴
- 导出 PDF 时与画布完全一致

这些都已经被 CanvasEditor 解决，自己重写成本是「周」级别。

## 集成方式

```
third_party/CanvasEditor/        git submodule，钉住 commit
├── packages/core                 Editor 内核
├── packages/delta                deltaSetLike 数据结构
├── packages/plugin               text / rect / image
└── packages/utils
```

- 它的 npm 包（`sketching-core`）是 0.0.1 空壳，**不能 npm 安装**，只能引源码
- Vite 用 alias 指向 `packages/*/src`
- 额外依赖只有 `resize-observer-polyfill`、`lodash-es`、`laser-utils`

## 数据格式

和现有 `简历-黄福.json` 完全一致：

```json
{ "x": 160, "y": 30, "width": 794, "height": 1722,
  "deltaSetLike": { "ROOT": { "children": ["hf0001"] }, "hf0001": { ... } } }
```

图片按 base64 内嵌在 `attrs.SRC` 里——一份简历图片不多，先不拆文件。

## 待定

1. 是否接入后端同步（表和接口已经在了，接的话和 `/library` 一样走「本地优先 + 可选同步」）
2. 图片超过多大时改外置文件
3. 导出 PDF 的入口放工具栏还是标题栏

## 开发方案 v1（2026-12-07 确认）

第一版按「方案 B：自写编辑层，core 提供画布/数据/历史/选区」实现。

### 范围

| 能力 | 说明 |
| --- | --- |
| 文字属性 | 字体（系统字体：微软雅黑/宋体/黑体/楷体/Inter/Arial）、字号、粗细、斜体、下划线、颜色、背景色、行高 |
| 分割线 / 矩形 | 线颜色、线宽、四边开关、填充色 |
| 图片 | 边框颜色/宽度、填充模式 |
| 图层 | 上移 / 下移 / 复制 / 删除 |
| 改字 | 双击打开编辑框，保存后回写 DATA（保留首个样式的字号颜色） |
| 历史 | 撤销 / 重做 |
| 存储 | 本地 `data/resumes/*.json` |
| 导出 | 一页 PDF（`printToPDF`） |

### 数据写入方式

统一走 core 的 Op：

```ts
editor.state.apply(Op.from(OP_TYPE.REVISE, { id, attrs: { DATA: nextData } }))
editor.state.apply(Op.from(OP_TYPE.DELETE, { id, parentId: "ROOT" }))
```

- 文字样式存在 `attrs.DATA` 的 `chars[].config`：`FAMILY / SIZE / WEIGHT / STYLE / UNDERLINE / STRIKE_THROUGH / COLOR / BACKGROUND / LINE_HEIGHT`
- 分割线是 `rect`：`border-color / border-width / L / R / T / B / fill-color`

### 第二版（暂不做）

- 圆形、圆角、渐变、阴影（需要写新的 Delta 插件）
- 文字对齐（数据里没有 align 字段，要扩展富文本）
- 图标库 / 贴纸、图片外置存储

### 当前进度

- [x] spike：Electron 渲染、插入、历史、滚动边界
- [ ] 属性面板
- [ ] 双击改字
- [ ] 本地文件存储
- [ ] 导出 PDF
