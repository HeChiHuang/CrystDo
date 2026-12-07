"""生成 CrystDo 手机端的主屏图标。

用法（仓库根目录）：  python CrystDo-frontend-mobile/scripts/gen-icons.py

产物：public/icons/{icon-192,icon-512,icon-maskable-512,apple-touch-icon}.png

图形是一个开口朝右的 C（CrystDo 的首字母）：深色底 + 强调色圆环，
右侧挖掉一个楔形缺口。用「整圆减内圆再减楔形」而不是 arc，
这样缺口边缘是直线，缩到 60px 的主屏尺寸也不会糊。
"""

import math
from pathlib import Path

from PIL import Image, ImageDraw

BG = (13, 17, 23, 255)          # --hl-canvas (dark)
ACCENT = (110, 168, 254, 255)   # --hl-accent (dark)
BASE = 1024
GAP_HALF = 26                   # 缺口半角（度），越大 C 的开口越宽

OUT = Path(__file__).resolve().parent.parent / "public" / "icons"


def draw_c(size: int, *, maskable: bool) -> Image.Image:
    img = Image.new("RGBA", (size, size), BG)
    draw = ImageDraw.Draw(img)

    center = size / 2
    # maskable 图标会被系统裁成圆形/圆角，内容要留在中间 80% 的安全区里
    outer = size * (0.27 if maskable else 0.335)
    stroke = size * (0.085 if maskable else 0.105)
    inner = outer - stroke

    draw.ellipse([center - outer, center - outer, center + outer, center + outer], fill=ACCENT)
    draw.ellipse([center - inner, center - inner, center + inner, center + inner], fill=BG)

    # 右上方挖一个楔形缺口，做出 C 的开口。
    # reach 取 outer*1.2：三角形外边的弦在中间会往回收，取小了缺口中间会留一道桥。
    reach = outer * 1.2
    wedge = [(center, center)]
    for angle in (-GAP_HALF, GAP_HALF):
        rad = math.radians(angle)
        wedge.append((center + reach * math.cos(rad), center + reach * math.sin(rad)))
    draw.polygon(wedge, fill=BG)

    return img


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)

    master = draw_c(BASE, maskable=False)
    master_maskable = draw_c(BASE, maskable=True)

    targets = [
        ("icon-512.png", 512, master),
        ("icon-192.png", 192, master),
        ("apple-touch-icon.png", 180, master),
        ("icon-maskable-512.png", 512, master_maskable),
    ]

    for name, px, source in targets:
        source.resize((px, px), Image.LANCZOS).save(OUT / name, "PNG", optimize=True)
        print(f"wrote {OUT / name} ({px}x{px})")


if __name__ == "__main__":
    main()
