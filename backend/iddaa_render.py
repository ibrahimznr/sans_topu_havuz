"""İddaa tahmin kuponunu ve sonuç kuponunu PNG/JPG/PDF olarak çizer. En fazla 20 maç tek A4 sayfasına sığar."""
import io
from datetime import datetime

from PIL import Image, ImageDraw

from coupon_render import (A4_H, AMBER, AMBER_INK, AMBER_SOFT, APP_NAME, GREEN, GREEN_SOFT, INK, LINE, MARGIN, MUTED,
                           RED, W, WHITE, ZEBRA, _brand, _center_text, _credit, _fmt_day, font)

HEADER_H = 262
ROW_H = 64
TOTAL_H = 100
FOOTER_H = 100
RED_SOFT = (254, 242, 242)
RIGHT = W - MARGIN

STATES = {"won": ("TUTTU", GREEN), "lost": ("TUTMADI", RED), "void": ("İPTAL", MUTED), "pending": ("BEKLİYOR", AMBER_INK)}
COUPON_STATES = {"won": ("KAZANDI", WHITE, GREEN), "lost": ("KAYBETTİ", WHITE, RED), "void": ("İPTAL", WHITE, MUTED),
                 "pending": ("SONUÇ BEKLENİYOR", AMBER_INK, AMBER_SOFT)}


def _num(x: float) -> str:
    return f"{x:,.2f}".replace(",", " ").replace(".", ",").replace(" ", ".")


def _fit(draw, text: str, fnt, width: float) -> str:
    if draw.textlength(text, font=fnt) <= width:
        return text
    while text and draw.textlength(text + "…", font=fnt) > width:
        text = text[:-1]
    return text.rstrip() + "…"


def _fit_size(draw, text: str, width: float, sizes=(23, 20, 18)):
    """Metni sığdığı en büyük yazıyla, hiçbiri yetmezse en küçükle kısaltarak döndürür."""
    for size in sizes:
        if draw.textlength(text, font=font("bold", size)) <= width:
            return text, font("bold", size)
    fnt = font("bold", sizes[-1])
    return _fit(draw, text, fnt, width), fnt


def _two_lines(draw, text: str, fnt, width: float):
    words, first = text.split(), ""
    while words and draw.textlength(f"{first} {words[0]}".strip(), font=fnt) <= width:
        first = f"{first} {words.pop(0)}".strip()
    if not first:  # boşluksuz uzun metin
        return [_fit(draw, text, fnt, width)]
    return [first] + ([_fit(draw, " ".join(words), fnt, width)] if words else [])


def score_text(r) -> str:
    if not r:
        return "—"
    if r.get("void"):
        return "Ert./İptal"
    return f"{r['ft_home']}-{r['ft_away']}"


def _badge(draw, text, fg, bg):
    fnt = font("bold", 22)
    w = draw.textlength(text, font=fnt) + 36
    draw.rounded_rectangle((RIGHT - w, 70, RIGHT, 112), radius=21, fill=bg)
    _center_text(draw, RIGHT - w / 2, 91, text, fnt, fg)


def render_page(c: dict, result: bool, fixed_height=None) -> Image.Image:
    rows = c["selections"]
    body = HEADER_H + len(rows) * ROW_H
    height = fixed_height or body + TOTAL_H + FOOTER_H
    img = Image.new("RGB", (W, height), WHITE)
    draw = ImageDraw.Draw(img)

    draw.rectangle((0, 0, W, 14), fill=AMBER)
    _brand(draw)
    draw.text((MARGIN, 60), "İddaa Sonuç Kuponu" if result else "İddaa Kuponu", font=font("bold", 48), fill=INK)
    if result:
        _badge(draw, *COUPON_STATES[c["status"]])
    else:
        _badge(draw, "TAHMİN", AMBER_INK, AMBER_SOFT)
    draw.text((MARGIN, 128), _fit(draw, c["name"], font("bold", 30), RIGHT - MARGIN), font=font("bold", 30), fill=INK)
    meta = f"{len(rows)} maç  ·  Dışa aktarma: {datetime.now().strftime('%d.%m.%Y %H:%M')}"
    if result:
        meta = f"{c['won']}/{len(rows)} tahmin tuttu  ·  " + meta
    draw.text((MARGIN, 172), meta, font=font("regular", 22), fill=MUTED)

    # Sütunlar: kod | maç | tahmin | oran | (skor | sonuç)
    x_code, x_match = MARGIN + 8, MARGIN + 110
    x_pick = 600 if result else 740
    x_odd = 890 if result else RIGHT - 12  # sağa yaslı
    x_score = 960
    head = font("bold", 19)
    y = HEADER_H - 38
    for x, t in ((x_code, "KOD"), (x_match, "MAÇ"), (x_pick, "TAHMİN")):
        draw.text((x, y), t, font=head, fill=MUTED)
    draw.text((x_odd, y), "ORAN", font=head, fill=MUTED, anchor="ra")
    if result:
        draw.text((x_score, y), "SKOR", font=head, fill=MUTED, anchor="ma")
        draw.text((RIGHT - 12, y), "SONUÇ", font=head, fill=MUTED, anchor="ra")
    draw.line((MARGIN, HEADER_H - 6, RIGHT, HEADER_H - 6), fill=LINE, width=2)

    main, small = font("bold", 23), font("regular", 18)
    for i, r in enumerate(rows):
        y0 = HEADER_H + i * ROW_H
        cy = y0 + ROW_H // 2
        bg = {"won": GREEN_SOFT, "lost": RED_SOFT}.get(r["state"]) if result else None
        bg = bg or (ZEBRA if i % 2 else None)
        if bg:
            draw.rectangle((MARGIN, y0, RIGHT, y0 + ROW_H), fill=bg)
        draw.text((x_code, cy), r["code"] or "", font=font("regular", 20), fill=MUTED, anchor="lm")
        wide = x_pick - x_match - 20
        teams, fnt = _fit_size(draw, f"{r['home']} - {r['away']}", wide)
        draw.text((x_match, y0 + 21), teams, font=fnt, fill=INK, anchor="lm")
        when = " ".join(x for x in (_fmt_day(r["match_date"]), r["match_time"]) if x)
        sub = "  ·  ".join(x for x in (when, r["league"]) if x)
        draw.text((x_match, y0 + 46), _fit(draw, sub, small, wide), font=small, fill=MUTED, anchor="lm")
        pick_w = x_odd - x_pick - 100
        if draw.textlength(r["pick"], font=main) <= pick_w:
            draw.text((x_pick, y0 + 21), r["pick"], font=main, fill=AMBER_INK, anchor="lm")
            draw.text((x_pick, y0 + 46), _fit(draw, r["market_label"], small, pick_w), font=small, fill=MUTED, anchor="lm")
        else:  # uzun serbest tahmin: tür adı yerine iki satır
            for k, line in enumerate(_two_lines(draw, r["pick"], font("bold", 18), pick_w)):
                draw.text((x_pick, y0 + 20 + 24 * k), line, font=font("bold", 18), fill=AMBER_INK, anchor="lm")
        draw.text((x_odd, cy), _num(r["odd"]), font=main, fill=INK, anchor="rm")
        if result:
            res = r["result"]
            if res and not res["void"]:
                has_ht = res["ht_home"] is not None
                _center_text(draw, x_score, y0 + 21 if has_ht else cy, score_text(res), main, INK)
                if has_ht:
                    _center_text(draw, x_score, y0 + 46, f"İY {res['ht_home']}-{res['ht_away']}", small, MUTED)
            else:
                _center_text(draw, x_score, cy, score_text(res), small, MUTED)
            text, color = STATES[r["state"]]
            draw.text((RIGHT - 12, cy), text, font=font("bold", 20), fill=color, anchor="rm")
        draw.line((MARGIN, y0 + ROW_H, RIGHT, y0 + ROW_H), fill=LINE, width=1)

    # Toplamlar
    odd = c["effective_odd"] if result else c["total_odd"]
    cells = [("TOPLAM ORAN", _num(odd))]
    if c["stake"]:
        cells.append(("TUTAR", f"{_num(c['stake'])} TL"))
        win = c["potential_win"] if not result else 0 if c["status"] == "lost" else c["max_win"]
        cells.append(("KAZANÇ" if result and c["status"] in ("won", "lost") else "OLASI KAZANÇ", f"{_num(win)} TL"))
    step = (RIGHT - MARGIN) // 3
    for i, (label, value) in enumerate(cells):
        x = MARGIN + 8 + i * step
        draw.text((x, body + 20), label, font=head, fill=MUTED)
        draw.text((x, body + 46), _fit(draw, value, font("bold", 32), step - 20), font=font("bold", 32), fill=INK)

    y = height - FOOTER_H + 24
    draw.line((MARGIN, y - 12, RIGHT, y - 12), fill=LINE, width=2)
    note = ("Sonuçlar elle girilmiştir; resmî sonuç değildir. Ertelenen/iptal maçın oranı 1,00 sayılır."
            if result else "Bu belge bir tahmin taslağıdır; oynanmış/resmî bir kupon değildir.")
    draw.text((MARGIN, y), note, font=font("regular", 19), fill=MUTED)
    _credit(draw, y + 28)
    return img


def render_iddaa(coupon: dict, fmt: str, result: bool = False) -> bytes:
    out = io.BytesIO()
    if fmt == "pdf":
        render_page(coupon, result, A4_H).save(out, "PDF", resolution=150, title=coupon["name"], author=APP_NAME, creator=APP_NAME)
    elif fmt == "png":
        render_page(coupon, result).save(out, "PNG", optimize=True)
    else:
        render_page(coupon, result).save(out, "JPEG", quality=92, optimize=True)
    return out.getvalue()
