"""Taslak kuponu görsel (PNG/JPG) ya da PDF olarak çizer (Pillow). Kuponda ve çıktıda havuz ID'si yer almaz."""
import io
import json
import os
from datetime import datetime
from functools import lru_cache
from typing import List, Optional

from PIL import Image, ImageDraw, ImageFont
from PIL.PngImagePlugin import PngInfo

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


def _ball(draw, cx, cy, n, color, size=BALL, outline=False):
    """Dolu top; outline=True ise içi boş halka (sonuçta isabet etmeyen sayı)."""
    r = size // 2
    fnt = font("bold", 22 if size >= BALL else 20)
    if outline:
        draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill=WHITE, outline=color, width=3)
        _center_text(draw, cx, cy + 1, str(n), fnt, color)
    else:
        draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill=color)
        _center_text(draw, cx, cy + 1, str(n), fnt, WHITE)


APP_NAME = "Kolon Havuzu"
EMBED_TAG = "kolon-havuzu-kupon:"


def embedded(name: str, columns: List[dict], game: str) -> str:
    """Çıktıya gömülen kupon bilgisi: dosya geri aktarıldığında yazı tanımaya gerek kalmaz. Yalnızca kuponda zaten
    görünenler vardır (ad, oyun, kolonlar); sahibi, hesap ya da havuz ID'si yoktur."""
    return EMBED_TAG + json.dumps({"name": name, "game": game, "columns": columns}, ensure_ascii=True, separators=(",", ":"))


def read_embedded(raw) -> Optional[dict]:
    """Gömülü bilgi yoksa ya da kurallara uymuyorsa None (dosya elle değiştirilmiş olabilir)."""
    from coupons_routes import CouponIn
    if isinstance(raw, bytes):
        raw = raw.decode("utf-8", "ignore")
    if not isinstance(raw, str) or not raw.startswith(EMBED_TAG) or len(raw) > 20000:
        return None
    try:
        c = CouponIn.model_validate_json(raw[len(EMBED_TAG):])
    except ValueError:
        return None
    return {"name": c.name, "game": c.game, "columns": c.column_docs()}


def _save(img: Image.Image, out: io.BytesIO, fmt: str, tag: str):
    if fmt == "png":
        info = PngInfo()
        info.add_text("kolon-havuzu", tag)
        img.save(out, "PNG", optimize=True, pnginfo=info)
    else:
        img.save(out, "JPEG", quality=92, optimize=True, comment=tag.encode())


def _brand(draw):
    """Üst şeridin altına program adı (sağ üst köşe)."""
    draw.text((W - MARGIN, 34), APP_NAME.upper(), font=font("bold", 18), fill=AMBER_INK, anchor="ra")


def _credit(draw, y):
    draw.text((W - MARGIN, y), f"{APP_NAME} ile hazırlanmıştır", font=font("regular", 18), fill=MUTED, anchor="ra")


def _title(game: str) -> str:
    return "Süper Loto" if game == "superloto" else "Şans Topu"


def _header(draw, name: str, total: int, page: Optional[str], game: str = "sanstopu"):
    draw.rectangle((0, 0, W, 14), fill=AMBER)
    _brand(draw)
    draw.text((MARGIN, 64), f"{_title(game)} Kuponu", font=font("bold", 50), fill=INK)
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
    if game == "superloto":
        draw.text((MARGIN + 90, y), "SAYILAR", font=font("bold", 20), fill=MUTED)
    else:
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
        text = ",".join(map(str, c["main_numbers"]))
        if c.get("bonus_number") is not None:
            _center_text(draw, x - 8, cy, "+", font("bold", 30), MUTED)
            _ball(draw, x + 42, cy, c["bonus_number"], RED)
            text += f"+{c['bonus_number']}"
        draw.text((W - MARGIN - 260, cy), text, font=font("regular", 24), fill=INK, anchor="lm")
        draw.line((MARGIN, y0 + ROW_H, W - MARGIN, y0 + ROW_H), fill=LINE, width=1)


def _footer(draw, height: int):
    y = height - FOOTER_H + 40
    draw.line((MARGIN, y - 20, W - MARGIN, y - 20), fill=LINE, width=2)
    draw.text((MARGIN, y), "Bu belge bir taslaktır; oynanmış/resmî bir kupon değildir.", font=font("regular", 22), fill=MUTED)
    _credit(draw, y + 2)


def render_page(name: str, columns: List[dict], total: int, start_no: int = 1,
                page: Optional[str] = None, fixed_height: Optional[int] = None, game: str = "sanstopu") -> Image.Image:
    height = fixed_height or HEADER_H + len(columns) * ROW_H + FOOTER_H + 20
    img = Image.new("RGB", (W, height), WHITE)
    draw = ImageDraw.Draw(img)
    _header(draw, name, total, page, game)
    _rows(draw, columns, start_no, HEADER_H)
    _footer(draw, height)
    return img


def render(name: str, columns: List[dict], fmt: str, game: str = "sanstopu") -> bytes:
    out = io.BytesIO()
    if fmt == "pdf":
        chunks = [columns[i:i + ROWS_PER_PDF_PAGE] for i in range(0, len(columns), ROWS_PER_PDF_PAGE)] or [[]]
        pages = [render_page(name, ch, len(columns), 1 + k * ROWS_PER_PDF_PAGE,
                             f"{k + 1}/{len(chunks)}" if len(chunks) > 1 else None, A4_H, game)
                 for k, ch in enumerate(chunks)]
        pages[0].save(out, "PDF", resolution=150, save_all=True, append_images=pages[1:], title=name, author=APP_NAME, creator=APP_NAME,
                      keywords=embedded(name, columns, game))
    else:
        img = render_page(name, columns, len(columns), game=game)
        _save(img, out, fmt, embedded(name, columns, game))
    return out.getvalue()


# ---------------------------------------------------------------------------
# Sonuç (seçilen çekilişe göre isabetler)
# ---------------------------------------------------------------------------
WINNING = ["5+1", "5+0", "4+1", "4+0", "3+1", "3+0", "2+1", "1+1", "0+1"]
SL_WINNING = ["6", "5", "4", "3"]  # Süper Loto: 6, 5, 4 ve 3 bilen
GREEN = (22, 163, 74)
GREEN_SOFT = (240, 253, 244)
RING = (148, 163, 184)
RING_RED = (248, 113, 113)
R_HEADER_H = 470
R_ROW_H = 58
R_BALL = 44
R_ROWS_PER_PAGE = (A4_H - R_HEADER_H - FOOTER_H) // R_ROW_H


def evaluate(col: dict, draw_doc: dict, game: str = "sanstopu") -> dict:
    drawn = set(draw_doc["main_numbers"])
    hits = sum(1 for n in col["main_numbers"] if n in drawn)
    if game == "superloto":
        return {"hits": hits, "bonus_hit": False, "key": str(hits), "winning": str(hits) in SL_WINNING}
    bonus_hit = col["bonus_number"] == draw_doc["bonus_number"]
    key = f"{hits}+{1 if bonus_hit else 0}"
    return {"hits": hits, "bonus_hit": bonus_hit, "key": key, "winning": key in WINNING}


def _fmt_day(d: Optional[str]) -> str:
    return ".".join(reversed(d.split("-"))) if d else "Tarihsiz"


def _result_header(draw, name, columns, draw_doc, results, page, game="sanstopu"):
    draw.rectangle((0, 0, W, 14), fill=AMBER)
    _brand(draw)
    draw.text((MARGIN, 64), f"{_title(game)} Kupon Sonucu", font=font("bold", 46), fill=INK)
    title = name if len(name) <= 60 else name[:57] + "…"
    draw.text((MARGIN, 136), title, font=font("bold", 30), fill=INK)
    meta = f"{len(columns)} kolon  ·  Dışa aktarma: {datetime.now().strftime('%d.%m.%Y %H:%M')}"
    if page:
        meta += f"  ·  Sayfa {page}"
    draw.text((MARGIN, 182), meta, font=font("regular", 22), fill=MUTED)

    # Çekiliş kartı
    top, bottom = 230, 330
    draw.rounded_rectangle((MARGIN, top, W - MARGIN, bottom), radius=18, fill=ZEBRA, outline=LINE, width=2)
    draw.text((MARGIN + 30, top + 30), "ÇEKİLİŞ SONUCU", font=font("bold", 20), fill=AMBER_INK)
    draw.text((MARGIN + 30, top + 58), _fmt_day(draw_doc.get("draw_date")), font=font("regular", 22), fill=MUTED)
    x, cy = MARGIN + 330, (top + bottom) // 2
    for n in draw_doc["main_numbers"]:
        _ball(draw, x, cy, n, BLUE)
        x += BALL + 16
    if game != "superloto":
        _center_text(draw, x - 6, cy, "+", font("bold", 30), MUTED)
        _ball(draw, x + 40, cy, draw_doc["bonus_number"], RED)

    # Özet
    winners = [r for r in results if r["winning"]]
    order = SL_WINNING if game == "superloto" else WINNING
    if winners:
        best = sorted((r["key"] for r in winners), key=order.index)[0]
        if game == "superloto":
            best = f"{best} bilen"
        text, color = f"{len(winners)} kolon ikramiye kategorisinde  ·  en iyi {best}", GREEN
    else:
        text, color = "Bu kuponda ikramiye kategorisine giren kolon yok.", MUTED
    draw.text((MARGIN, 360), text, font=font("bold", 24), fill=color)

    y = R_HEADER_H - 40
    draw.text((MARGIN + 8, y), "#", font=font("bold", 20), fill=MUTED)
    draw.text((MARGIN + 80, y), "NUMARALARIN", font=font("bold", 20), fill=MUTED)
    draw.text((W - MARGIN - 150, y), "SONUÇ", font=font("bold", 20), fill=MUTED)
    draw.line((MARGIN, R_HEADER_H - 8, W - MARGIN, R_HEADER_H - 8), fill=LINE, width=2)


def _result_rows(draw, columns, results, draw_doc, start_no, top):
    drawn = set(draw_doc["main_numbers"])
    for i, (c, r) in enumerate(zip(columns, results)):
        y0 = top + i * R_ROW_H
        cy = y0 + R_ROW_H // 2
        if r["winning"]:
            draw.rectangle((MARGIN, y0, W - MARGIN, y0 + R_ROW_H), fill=GREEN_SOFT)
        draw.text((MARGIN + 8, cy), str(start_no + i), font=font("regular", 22), fill=MUTED, anchor="lm")
        x = MARGIN + 80 + R_BALL // 2
        for n in c["main_numbers"]:
            hit = n in drawn
            _ball(draw, x, cy, n, BLUE if hit else RING, R_BALL, outline=not hit)
            x += R_BALL + 14
        if c.get("bonus_number") is not None:
            x += 20
            _ball(draw, x, cy, c["bonus_number"], RED if r["bonus_hit"] else RING_RED, R_BALL, outline=not r["bonus_hit"])
        bx = W - MARGIN - 150
        if r["winning"]:
            draw.rounded_rectangle((bx, cy - 18, bx + 76, cy + 18), radius=8, fill=GREEN)
            _center_text(draw, bx + 38, cy, r["key"], font("bold", 22), WHITE)
        else:
            draw.text((bx + 10, cy), r["key"], font=font("regular", 22), fill=MUTED, anchor="lm")
        draw.line((MARGIN, y0 + R_ROW_H, W - MARGIN, y0 + R_ROW_H), fill=LINE, width=1)


def _result_footer(draw, height, game="sanstopu"):
    y = height - FOOTER_H + 30
    draw.line((MARGIN, y - 16, W - MARGIN, y - 16), fill=LINE, width=2)
    draw.text((MARGIN, y), "Dolu toplar bu çekilişte çıkan sayılardır; halka olanlar isabet etmemiştir.",
              font=font("regular", 20), fill=MUTED)
    cats = "6, 5, 4 ve 3 bilen" if game == "superloto" else "5+1, 5, 4+1, 4, 3+1, 3, 2+1, 1+1, 0+1"
    draw.text((MARGIN, y + 30), f"Yeşil: ikramiye kategorisi ({cats}). Taslaktır; resmî sonuç değildir.",
              font=font("regular", 20), fill=MUTED)
    _credit(draw, y + 32)


def render_result_page(name, columns, results, draw_doc, start_no=1, page=None, fixed_height=None, all_results=None,
                       game="sanstopu"):
    height = fixed_height or R_HEADER_H + len(columns) * R_ROW_H + FOOTER_H + 20
    img = Image.new("RGB", (W, height), WHITE)
    draw = ImageDraw.Draw(img)
    _result_header(draw, name, all_results["columns"], draw_doc, all_results["results"], page, game)
    _result_rows(draw, columns, results, draw_doc, start_no, R_HEADER_H)
    _result_footer(draw, height, game)
    return img


def render_result(name: str, columns: List[dict], draw_doc: dict, fmt: str, game: str = "sanstopu") -> bytes:
    results = [evaluate(c, draw_doc, game) for c in columns]
    everything = {"columns": columns, "results": results}
    out = io.BytesIO()
    if fmt == "pdf":
        n = R_ROWS_PER_PAGE
        idx = [(i, min(i + n, len(columns))) for i in range(0, len(columns), n)] or [(0, 0)]
        pages = [render_result_page(name, columns[a:b], results[a:b], draw_doc, a + 1,
                                    f"{k + 1}/{len(idx)}" if len(idx) > 1 else None, A4_H, everything, game)
                 for k, (a, b) in enumerate(idx)]
        pages[0].save(out, "PDF", resolution=150, save_all=True, append_images=pages[1:], title=name, author=APP_NAME, creator=APP_NAME,
                      keywords=embedded(name, columns, game))
    else:
        img = render_result_page(name, columns, results, draw_doc, all_results=everything, game=game)
        _save(img, out, fmt, embedded(name, columns, game))
    return out.getvalue()
