"""Dışarıdan kupon aktarma. Çoğu test modülü doğrudan çağırır; son bölüm çalışan backend'e gider."""
import io
import os
import sys

import pytest
import requests
from dotenv import load_dotenv
from PIL import Image, ImageDraw, ImageFilter

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import coupon_scan as cs  # noqa: E402
from coupon_render import EMBED_TAG, font, render, render_result  # noqa: E402

load_dotenv(os.path.join(os.path.dirname(__file__), "..", ".env"))
BASE = os.environ.get("REACT_APP_BACKEND_URL", "http://localhost:8002").rstrip("/")
ST = [{"main_numbers": m, "bonus_number": b} for m, b in
      [([1, 5, 6, 16, 29], 14), ([3, 12, 26, 30, 32], 8), ([8, 9, 11, 18, 19], 9), ([7, 13, 22, 28, 33], 1)]]
SL = [{"main_numbers": m} for m in ([1, 7, 11, 24, 43, 60], [2, 9, 17, 38, 51, 58], [4, 14, 26, 35, 47, 49])]
DRAW = {"main_numbers": [1, 5, 16, 22, 33], "bonus_number": 1, "draw_date": "2026-12-30"}
SL_DRAW = {"main_numbers": [1, 7, 24, 38, 47, 49], "draw_date": "2026-12-27"}


def cols(out, game=None):
    return [{"main_numbers": r["numbers"], **({"bonus_number": r["bonus"]} if r["bonus"] is not None else {})}
            for r in out["rows"][game or out["game"]] if r["ok"]]


def reencode(data, fmt="JPEG", **kw):
    """Mesajlaşma uygulaması gibi: gömülü bilgi kaybolur."""
    b = io.BytesIO()
    img = Image.open(io.BytesIO(data)).convert("RGB")
    if kw.pop("shrink", False):
        img = img.resize((img.width * 3 // 4, img.height * 3 // 4))
    img.info = {}
    img.save(b, fmt, **kw)
    return b.getvalue()


def paper(lines, fnt, size=64, angle=1.5, bg=(236, 232, 220)):
    img = Image.new("RGB", (1000, 120 + 110 * len(lines)), bg)
    d = ImageDraw.Draw(img)
    for i, t in enumerate(lines):
        d.text((60, 50 + i * 110), t, font=fnt, fill=(35, 40, 90))
    img = img.rotate(angle, expand=True, fillcolor=(150, 140, 125)).filter(ImageFilter.GaussianBlur(0.8))
    b = io.BytesIO()
    img.save(b, "JPEG", quality=80)
    return b.getvalue()


@pytest.mark.parametrize("fmt", ["pdf", "png", "jpg"])
@pytest.mark.parametrize("game,columns,draw", [("sanstopu", ST, DRAW), ("superloto", SL, SL_DRAW)])
def test_own_export_is_exact(fmt, game, columns, draw):
    for data in (render("Çılgın Kupon ığüş", columns, fmt, game), render_result("Çılgın Kupon ığüş", columns, draw, fmt, game)):
        out = cs.scan(data)
        assert (out["source"], out["game"], out["name"]) == ("embedded", game, "Çılgın Kupon ığüş")
        assert cols(out) == columns


@pytest.mark.parametrize("game,columns,draw", [("sanstopu", ST, None), ("superloto", SL, None), ("sanstopu", ST, DRAW), ("superloto", SL, SL_DRAW)])
def test_own_image_without_embedded_data(game, columns, draw):
    data = render_result("kupon_01", columns, draw, "png", game) if draw else render("kupon_01", columns, "png", game)
    out = cs.scan(reencode(data, quality=70, shrink=True))
    assert (out["source"], out["game"]) == ("native", game)
    assert cols(out) == columns
    assert "kupon" in out["name"]


def test_tampered_embedded_data_is_ignored():
    from coupon_render import read_embedded
    assert read_embedded(EMBED_TAG + '{"game":"sanstopu","columns":[{"main_numbers":[1,2,3,4,99],"bonus_number":1}]}') is None
    assert read_embedded(EMBED_TAG + '{"game":"sanstopu","columns":[{"main_numbers":[1,2,3,4,5],"bonus_number":1,"id":7}]}') is None
    assert read_embedded("başka") is None


@pytest.mark.parametrize("text,numbers,bonus,ok", [
    ("3 7 12 25 33 + 4", [3, 7, 12, 25, 33], 4, True),
    ("1-9-14 -2○- 31+ 11", [1, 9, 14, 20, 31], 11, True),
    ("5, 8,17, 22, 34 / 2", [5, 8, 17, 22, 34], 2, True),
    ("A:0307122533+04", [3, 7, 12, 25, 33], 4, True),
    ("B: 01 091420 31 + 11", [1, 9, 14, 20, 31], 11, True),
    ("2 3 12 26 30 32 + 8", [3, 12, 26, 30, 32], 8, True),
    ("33 7 25 3 12 + 4", [3, 7, 12, 25, 33], 4, False),
    ("3 7 12 25 33 4", [3, 7, 12, 25, 33], 4, True),
    ("3,12,26,30,328", [3, 12, 26, 30, 32], 8, False),
    ("3 7 12 25 + 4", [3, 7, 12, 25, None], 4, False),
])
def test_parse_sanstopu(text, numbers, bonus, ok):
    r = cs.parse_line(text, "sanstopu")
    assert r and (r["numbers"], r["bonus"], r["ok"]) == (numbers, bonus, ok)


@pytest.mark.parametrize("text", ["CEKILIS: 30/12/2026", "TUTAR: 90,00 TL", "0412 33459981 2201", "Tel 0532 111 22 33", "14:35", "", "+", "7"])
def test_noise_is_not_a_column(text):
    for game in cs.RULES:
        r = cs.parse_line(text, game)
        assert not r or not r["ok"]


def test_parse_superloto():
    assert cs.parse_line("C) 04 14 26 35 47 49", "superloto")["ok"]
    assert cs.parse_line("4 14 26 35 47 + 9", "superloto") is None
    assert not cs.parse_line("4 14 26 35 47 61", "superloto")["ok"]
    assert cs.choose_game(cs.rows_from_lines([["4 14 26 35 47 49"]]), "", "sanstopu") == ("superloto", True)


def test_blank_play_slip_grid_is_dropped():
    grid = [[" ".join(map(str, range(a, a + 6)))] for a in range(1, 55, 6)]
    assert cs.rows_from_lines(grid)["superloto"] == []


def test_dealer_like_receipt_photo():
    lines = ["ŞANS TOPU", "ÇEKİLİŞ: 30/12/2026", "A: 03 07 12 25 33 + 04", "B: 01 09 14 20 31 + 11", "TUTAR: 90,00 TL", "0412 3345 9981 2201"]
    out = cs.scan(paper(lines, font("regular", 56), angle=-2))
    assert (out["source"], out["game"], out["game_certain"], out["name"]) == ("ocr", "sanstopu", True, None)
    assert [c["main_numbers"] for c in cols(out)] == [[3, 7, 12, 25, 33], [1, 9, 14, 20, 31]]


def test_incomplete_line_is_shown_not_dropped():
    from PIL import ImageFont
    hand = r"C:\Windows\Fonts\inkfree.ttf"
    fnt = ImageFont.truetype(hand, 64) if os.path.exists(hand) else font("regular", 64)
    rows = cs.scan(paper(["3 7 12 25 33 + 4", "1 9 14 20 31 + 11", "5 8 17 22 + 2"], fnt))["rows"]["sanstopu"]
    assert len(rows) == 3 and not rows[2]["ok"] and None in rows[2]["numbers"] and rows[2]["bonus"] == 2
    unread = cs.parse_line("581722 + 2", "sanstopu")
    assert unread["numbers"] == [None] * 5 and unread["text"] and not unread["ok"]


def test_rotated_photo_reads_after_turning():
    img = Image.open(io.BytesIO(paper(["4 14 26 35 47 49", "2 9 17 38 51 58"], font("regular", 64), angle=0))).rotate(90, expand=True)
    b = io.BytesIO()
    img.save(b, "PNG")
    out = cs.scan(b.getvalue(), rotate=90)
    assert out["game"] == "superloto" and len(cols(out)) == 2


def test_photo_of_printed_own_coupon():
    page = Image.open(io.BytesIO(render("yeni_yil_01", ST, "png"))).convert("RGB")
    table = Image.new("RGB", (page.width + 200, page.height + 200), (120, 100, 80))
    table.paste(page, (100, 100))
    b = io.BytesIO()
    table.rotate(2, expand=True, resample=Image.BICUBIC, fillcolor=(120, 100, 80)).save(b, "JPEG", quality=75)
    out = cs.scan(b.getvalue())
    assert (out["source"], out["game"]) == ("ocr", "sanstopu") and cols(out) == ST
    assert out["name"] and "yil" in out["name"]


def test_bad_files():
    for data in (b"", b"merhaba", b"%PDF-1.4 bozuk"):
        with pytest.raises(cs.ScanError):
            cs.scan(data)


def test_endpoint_without_login():
    post = lambda data, **q: requests.post(f"{BASE}/api/coupons/scan", params=q, files={"file": ("k", data)}, timeout=60)  # noqa: E731
    r = post(render("Ziyaretçi", ST, "pdf"), game="superloto", rotate=90)
    assert r.status_code == 200 and r.json()["name"] == "Ziyaretçi" and len(r.json()["rows"]["sanstopu"]) == 4
    assert post(b"x").status_code == 400 and post(b"x", rotate=45).status_code == 422
    assert post(b"0" * (10 * 1024 * 1024 + 1)).status_code == 400
