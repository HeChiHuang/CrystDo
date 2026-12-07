# 品牌资源

CrystDo 的图标与封面。**母版都在这里，三个端各自取用。**

## 文件

| 文件 | 用途 |
| --- | --- |
| `crystdo-1024.png` | 图标母版（1024×1024，圆角底板、透明四角） |
| `crystdo.ico` | Windows 图标，内含 16/24/32/48/64/128/256 七档 |
| `crystdo-mark.svg` | 矢量化大图（约 1.1 MB，**只适合网页大图**，别拿来做小图标） |
| `crystdo-mark-small.svg` | 小尺度标识：一颗晶体。界面里用它，16px 仍清楚 |
| `cover-desktop.png` | 桌面封面 2560×1440 |
| `cover-phone.png` | 手机封面 1179×2556 |
| `size-sheet.png` | 尺寸检查表（深底 / 浅底各一排 16→256），改版后先看它 |

## 各端用哪份

| 位置 | 文件 |
| --- | --- |
| `CrystDo-frontend-mobile/public/icons/` | `icon-192.png`、`icon-512.png`、`icon-maskable-512.png`、`apple-touch-icon.png` |
| `CrystDo-frontend-mobile/public/favicon.ico` | 浏览器标签页 |
| `CrystDo-frontend-mobile/public/icons/mark-64.png` | 界面里的小标识（表头、抽屉） |
| `CrystDo-frontend-desktop/build/icon.ico` | Electron 窗口 / 任务栏图标 |
| `CrystDo-frontend-desktop/src/assets/brand-mark.png` | 界面里的小标识（标题栏） |
| `CrystDo-frontend-web/public/` | `favicon.ico`、`icon-192.png`、`apple-touch-icon.png` |

**两套标，分工不同**：App 图标（窗口、任务栏、主屏）用完整插画；界面内的小尺寸一律用
`crystdo-mark-small.svg` 那颗晶体——插画缩到 18px 会糊成色块，晶体在 16px 仍认得出。

主题色跟着图标底色走：`#070d20`（`manifest.webmanifest` 与各端 `theme-color`）。

## 怎么来的

原图是 AI 生成的插画，不是矢量。图标的做法是**位图主体 + 圆角底板**，而不是矢量化：

1. 裁掉右下角水印（裁切框 `(0,0)-(1400,1400)`）
2. 主体缩到 90%，按实测中心摆正，四边用 smoothstep 渐隐到同色暗底
3. 圆角底板半径 226‰，内缘一道极淡的亮线

矢量化试过（VTracer，3781 条路径），但**柔和的光晕会被切成色带、还会带白噪点**，128px 以下明显劣化，所以只留了 `crystdo-mark.svg` 做大图备份。

生成脚本目前在 `.tmp/logo-work/`（临时目录），需要长期复现的话可以搬进 `brand/tools/`。

## 待确认

目录名 `brand/` 是按 `AGENTS.md` 约定提的候选，还没跟你确认过。
