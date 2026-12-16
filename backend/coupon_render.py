"""Taslak kuponu görsel (PNG/JPG) ya da PDF olarak çizer (Pillow). Kuponda ve çıktıda havuz ID'si yer almaz."""
import io
import os
from datetime import datetime
from functools import lru_cache
from typing import List, Optional

from PIL import Image, ImageDraw, ImageFont

W = 1240                    # A4 genişliği, 150 dpi
A4_H = 1754                 # A4 yüksekliği, 150 dpi
MARGIN = 80
HEADER_H = 300
FOOTER_H = 110
ROW_H = 66                 # 20 kolon (kupon sınırı) tek A4 sayfasına sığar
BALL = 52
ROWS_PER_PDF_PAGE = (A4_H - HEADER_H - FOOTER_H) // ROW_H

INK = (15, 23, 42)
MUTED = (100, 116, 139)
LINE = (226, 232, 240)
ZEBRA = (248, 250, 252)
AMBER = (245, 158, 11)
AMBER_SOFT = (254, 243, 199)
AMBER_INK = (146, 64, 14)
BLUE = (37, 99, 235)
RED = (220, 38, 38)
WHITE = (255, 255, 255)

FONT_DIRS = [
    os.path.join(os.environ.get("WINDIR", r"C:\Windows"), "Fonts"),
    "/usr/share/fonts/truetype/dejavu", "/usr/share/fonts/truetype/liberation", "/usr/share/fonts/TTF",
    "/Library/Fonts", "/System/Library/Fonts/Supplemental",
]
FONT_FILES = {
    "regular": ["segoeui.ttf", "arial.ttf", "DejaVuSans.ttf", "LiberationSans-Regular.ttf", "Arial.ttf"],
    "bold": ["segoeuib.ttf", "arialbd.ttf", "DejaVuSans-Bold.ttf", "LiberationSans-Bold.ttf", "Arial Bold.ttf"],
}


@lru_cache(maxsize=None)
def font(weight: str, size: int):
    for name in FONT_FILES[weight]:
        for d in FONT_DIRS:
            path = os.path.join(d, name)
            if os.path.exists(path):
                return ImageFont.truetype(path, size)
    return ImageFont.load_default(size=size)


def _center_text(draw, cx, cy, text, fnt, fill):
    draw.text((cx, cy), text, font=fnt, fill=fill, anchor="mm")


def _ball(draw, cx, cy, n, color):
    r = BALL // 2
    draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill=color)
    _center_text(draw, cx, cy + 1, str(n), font("bold", 22), WHITE)


def _header(draw, name: str, total: int, page: Optional[str]):
    draw.rectangle((0, 0, W, 14), fill=AMBER)
    draw.text((MARGIN, 64), "Şans Topu Kuponu", font=font("bold", 50), fill=INK)
    # "TASLAK" rozeti
    badge_font = font("bold", 22)
    bw = draw.textlength("TASLAK", font=badge_font) + 36
    draw.rounded_rectangle((W - MARGIN - bw, 70, W - MARGIN, 112), radius=21, fill=AMBER_SOFT)
    _center_text(draw, W - MARGIN - bw / 2, 91, "TASLAK", badge_font, AMBER_INK)

    title = name if len(name) <= 60 else name[:57] + "…"
    draw.text((MARGIN, 140), title, font=font("bold", 32), fill=INK)
    meta = f"{total} kolon  ·  Dışa aktarma: {datetime.now().strftime('%d.%m.%Y %H:%M')}"
    if page:
        meta += f"  ·  Sayfa {page}"
    draw.text((MARGIN, 190), meta, font=font("regular", 24), fill=MUTED)

    y = HEADER_H - 40
    draw.text((MARGIN + 8, y), "#", font=font("bold", 20), fill=MUTED)
    draw.text((MARGIN + 90, y), "ANA SAYILAR", font=font("bold", 20), fill=MUTED)
    draw.text((MARGIN + 90 + 5 * (BALL + 18) + 50, y), "ARTI", font=font("bold", 20), fill=MUTED)
    draw.text((W - MARGIN - 260, y), "KOLON", font=font("bold", 20), fill=MUTED)
    draw.line((MARGIN, HEADER_H - 8, W - MARGIN, HEADER_H - 8), fill=LINE, width=2)


def _rows(draw, columns: List[dict], start_no: int, top: int):
    for i, c in enumerate(columns):
        y0 = top + i * ROW_H
        cy = y0 + ROW_H // 2
        if i % 2 == 1:
            draw.rectangle((MARGIN, y0, W - MARGIN, y0 + ROW_H), fill=ZEBRA)
        draw.text((MARGIN + 8, cy), str(start_no + i), font=font("regular", 24), fill=MUTED, anchor="lm")
        x = MARGIN + 90 + BALL // 2
        for n in c["main_numbers"]:
            _ball(draw, x, cy, n, BLUE)
            x += BALL + 18
        _center_text(draw, x - 8, cy, "+", font("bold", 30), MUTED)
        _ball(draw, x + 42, cy, c["bonus_number"], RED)
        text = f"{','.join(map(str, c['main_numbers']))}+{c['bonus_number']}"
        draw.text((W - MARGIN - 260, cy), text, font=font("regular", 24), fill=INK, anchor="lm")
        draw.line((MARGIN, y0 + ROW_H, W - MARGIN, y0 + ROW_H), fill=LINE, width=1)


def _footer(draw, height: int):
    y = height - FOOTER_H + 40
    draw.line((MARGIN, y - 20, W - MARGIN, y - 20), fill=LINE, width=2)
    draw.text((MARGIN, y), "Bu belge bir taslaktır; oynanmış/resmî bir kupon değildir.", font=font("regular", 22), fill=MUTED)


def render_page(name: str, columns: List[dict], total: int, start_no: int = 1,
                page: Optional[str] = None, fixed_height: Optional[int] = None) -> Image.Image:
    height = fixed_height or HEADER_H + len(columns) * ROW_H + FOOTER_H + 20
    img = Image.new("RGB", (W, height), WHITE)
    draw = ImageDraw.Draw(img)
    _header(draw, name, total, page)
    _rows(draw, columns, start_no, HEADER_H)
    _footer(draw, height)
    return img


def render(name: str, columns: List[dict], fmt: str) -> bytes:
    out = io.BytesIO()
    if fmt == "pdf":
        chunks = [columns[i:i + ROWS_PER_PDF_PAGE] for i in range(0, len(columns), ROWS_PER_PDF_PAGE)] or [[]]
        pages = [render_page(name, ch, len(columns), 1 + k * ROWS_PER_PDF_PAGE,
                             f"{k + 1}/{len(chunks)}" if len(chunks) > 1 else None, A4_H)
                 for k, ch in enumerate(chunks)]
        pages[0].save(out, "PDF", resolution=150, save_all=True, append_images=pages[1:], title=name)
    else:
        img = render_page(name, columns, len(columns))
        if fmt == "png":
            img.save(out, "PNG", optimize=True)
        else:
            img.save(out, "JPEG", quality=92, optimize=True)
    return out.getvalue()
