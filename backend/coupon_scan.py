"""Dışarıdan kupon aktarma: PDF / PNG / JPG ya da fotoğraftan kolonları okur. Dosya hiçbir yere kaydedilmez ve
dış servise gönderilmez; yazı tanıma (RapidOCR) bu sunucuda çalışır.

Üç yol, kesinden belirsize:
1. embedded  Kolon Havuzu çıktısının içine gömülü kupon bilgisi: birebir okunur.
2. native    Gömülü bilgisi olmayan (eski ya da mesajlaşma uygulamasından geçmiş) Kolon Havuzu dosyası: yerleşimi
             bilindiği için yalnızca kolon satırları okunur; toplar ve yanındaki yazı birbirini doğrular.
3. ocr       Diğer her şey (bayi kuponu, el yazısı, fotoğraf): okunabilen satırlar; emin olunmayanlar ok=False.
"""
import io
import re
import threading
import unicodedata
from itertools import product
from typing import Dict, List, Optional

import numpy as np
from PIL import Image, ImageOps

from coupon_render import (AMBER, APP_NAME, BALL, FOOTER_H, HEADER_H, MARGIN, R_BALL, R_HEADER_H, R_ROW_H, ROW_H, W,
                           font, read_embedded)

MAX_BYTES = 10 * 1024 * 1024
MAX_PIXELS = 40_000_000
MAX_PAGES = 5
MAX_ROWS = 60
MAX_BOXES = 260
OCR_SIDE = 1280
RULES = {"sanstopu": (5, 34, 14), "superloto": (6, 60, None)}


class ScanError(ValueError):
    """Kullanıcıya gösterilebilir hata."""


_engine = None
_engine_lock = threading.Lock()


def engine():
    """İlk taramada yüklenir (~1-2 sn); başlangıcı yavaşlatmaz."""
    global _engine
    with _engine_lock:
        if _engine is None:
            try:
                from rapidocr_onnxruntime import RapidOCR
            except ImportError:
                raise ScanError("Yazı tanıma bu sunucuda kurulu değil (pip install -r requirements.txt).")
            _engine = RapidOCR(use_cls=False, intra_op_num_threads=4, inter_op_num_threads=1, rec_batch_num=8)
        return _engine


def _recognize(crops: List[np.ndarray]) -> List[str]:
    if not crops:
        return []
    res, _ = engine().text_rec([c[:, :, ::-1] for c in crops])  # model BGR bekler
    return [r[0] for r in res]


# ---------------------------------------------------------------------------
# Satır çözümleme
# ---------------------------------------------------------------------------
def normalize(text: str) -> str:
    t = unicodedata.normalize("NFKC", text).replace("十", "+").replace("＋", "+").replace("○", "0").replace("〇", "0")
    t = re.sub(r"(?<=\d)[oO]|(?<![A-Za-z])[oO](?=\d)", "0", t)
    return re.sub(r"(?<=\d)[lI!]|(?<![A-Za-z])[lI!](?=\d)", "1", t)


def _splits(tok: str) -> List[tuple]:
    """Bitişik okunan rakamların 1-2 haneli bölünüşleri: '1629' → (16,29), (1,6,29)…"""
    if not tok:
        return [()]
    out = []
    for n in (2, 1):
        if len(tok) >= n and (n == 2 or tok[0] != "0"):
            out += [(int(tok[:n]),) + rest for rest in _splits(tok[n:])]
    return out


def _pick(tokens: List[str], pick: int, top: int):
    """Rakam dizisinden kurala uyan sayılar. (sayılar, kesin mi) ya da None."""
    if not tokens or sum(map(len, tokens)) > 2 * pick + 2:
        return None

    def valid(ns):
        return len(ns) == pick and len(set(ns)) == pick and all(1 <= n <= top for n in ns)
    if all(len(t) <= 2 for t in tokens):
        plain = tuple(map(int, tokens))
        # Kuponlar küçükten büyüğe yazılır; sıra bozuksa bir rakam yanlış okunmuş olabilir
        return (sorted(plain), list(plain) == sorted(plain)) if valid(plain) else None
    if all(len(t) % 2 == 0 for t in tokens):  # bayi kuponu: 03 07 12 → 030712
        pairs = tuple(int(t[i:i + 2]) for t in tokens for i in range(0, len(t), 2))
        if valid(pairs) and list(pairs) == sorted(pairs):
            return list(pairs), True
    found = {ns for combo in product(*map(_splits, tokens)) for ns in [sum(combo, ())] if valid(ns) and list(ns) == sorted(ns)}
    return (list(found.pop()), False) if len(found) == 1 else None


NOISE = re.compile(r"\d{1,2}\s*[./-]\s*\d{1,2}\s*[./-]\s*20\d\d|\d{1,2}:\d{2}(?!\d)|\bTL\b|₺", re.I)


def parse_line(text: str, game: str) -> Optional[dict]:
    """Bir satırdaki kolon. Kolona benzeyen ama tam okunamayan satır ok=False ile (eksikleri None) döner."""
    pick, top, bonus_max = RULES[game]
    t = normalize(text)
    if NOISE.search(t):
        return None
    t = re.sub(r"^\s*(?:[A-Za-z]|\d{1,2}(?=\s*[:)]))\s*[:.)\]-]*\s*(?=\d)", "", t)  # "A:", "3)" satır etiketi
    if len(re.findall(r"[^\W\d_]", t)) > 2:
        return None
    row = {"numbers": [None] * pick, "bonus": None, "ok": False, "text": text.strip()[:80]}
    bonus, main = None, t
    if bonus_max:
        m = re.search(r"^(.*\d.*?)\s*[+/|&]\s*(\d{1,2})\D*$", t)
        if m and 1 <= int(m[2]) <= bonus_max:
            main, bonus = m[1], int(m[2])
    elif "+" in t:
        return None
    toks = re.findall(r"\d+", main)
    if not toks or (bonus is None and all(len(x) >= 4 for x in toks) and len(toks) > 1):  # barkod / seri no
        return None

    def done(numbers, b, sure):
        return {**row, "numbers": numbers, "bonus": b, "ok": sure}
    tries = [toks]
    if len(toks) > 1 and len(toks[0]) <= 2:
        tries.append(toks[1:])  # baştaki satır numarası
    for i, ts in enumerate(tries):
        if not bonus_max or bonus is not None:
            got = _pick(ts, pick, top)
            if got:
                return done(got[0], bonus, got[1])
        elif len(ts) == pick + 1 and len(ts[-1]) <= 2 and 1 <= int(ts[-1]) <= bonus_max:
            got = _pick(ts[:-1], pick, top)  # artı işareti okunamamış: "3 7 12 25 33 4"
            if got:
                return done(got[0], int(ts[-1]), got[1] and int(ts[-1]) < got[0][-1] and i == 0)
        elif len(ts) == pick and 3 <= len(ts[-1]) <= 4:  # "3,12,26,30,328": artı yutulmuş
            got = [(g, int(ts[-1][k:])) for k in (1, 2) for g in [_pick(ts[:-1] + [ts[-1][:k]], pick, top)]
                   if g and ts[-1][k:] and int(ts[-1][k:]) in range(1, bonus_max + 1) and g[0][-1] == int(ts[-1][:k])]
            if len(got) == 1:
                return done(got[0][0][0], got[0][1], False)
    nums = [int(x) for x in toks if len(x) <= 2 and 1 <= int(x) <= top]
    if len(nums) < max(3, pick - 2) or len(toks) > pick + 2:
        # Artı topu okunan satır kesin bir kolondur: sayıları ayrılamasa da sessizce atlanmaz, kullanıcı tamamlar
        return {**row, "bonus": bonus} if bonus is not None and 4 <= sum(map(len, toks)) <= 2 * pick + 2 else None
    nums = list(dict.fromkeys(nums))[:pick]
    return {**row, "numbers": nums + [None] * (pick - len(nums)), "bonus": bonus}


def is_run(row: dict) -> bool:
    ns = row["numbers"]
    return None not in ns and all(b - a == 1 for a, b in zip(ns, ns[1:]))


def clean_rows(rows: List[dict]) -> List[dict]:
    """Yinelenenleri ve boş oyun kartındaki basılı sayı tablosunu (1 2 3 4 5 6 / 7 8 9…) ayıklar."""
    if sum(map(is_run, rows)) >= 3:
        rows = [r for r in rows if not is_run(r)]
    seen, out = set(), []
    for r in rows:
        k = (tuple(r["numbers"]), r["bonus"])
        if k not in seen:
            seen.add(k)
            out.append(r)
    return out[:MAX_ROWS]


def fold(text: str) -> str:
    t = unicodedata.normalize("NFKD", text.replace("ı", "i").replace("İ", "I")).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]", "", t.lower())


def guess_game(text: str) -> Optional[str]:
    t = fold(text)
    return "superloto" if "superloto" in t else "sanstopu" if "sanstopu" in t else None


def rows_from_lines(lines: List[List[str]]) -> Dict[str, List[dict]]:
    """lines: her satırın soldan sağa yazı parçaları. Yan yana iki kolon tek satırda olabilir."""
    out = {}
    for game in RULES:
        rows = []
        for parts in lines:
            whole = [r for r in (parse_line(p, game) for p in parts) if r and r["ok"]]
            if not whole:
                joined = parse_line(" ".join(parts), game)
                alone = [r for r in (parse_line(p, game) for p in parts) if r and None not in r["numbers"]]
                whole = [joined] if joined and (joined["ok"] or not alone) else alone[:1]
            rows += whole
        out[game] = clean_rows(rows)
    return out


def choose_game(rows: Dict[str, List[dict]], text: str, hint: str) -> tuple:
    named = guess_game(text)
    if named:
        return named, True
    good = {g: sum(r["ok"] for r in rs) for g, rs in rows.items()}
    if not any(good.values()):
        good = {g: sum(None not in r["numbers"] and (g == "superloto" or r["bonus"] is not None) for r in rs) for g, rs in rows.items()}
    if good["sanstopu"] and not good["superloto"]:
        return "sanstopu", True
    if any((n or 0) > 34 for r in rows["superloto"] if r["ok"] or not good["sanstopu"] for n in r["numbers"]):
        return "superloto", True
    if good["superloto"] != good["sanstopu"]:
        return max(good, key=good.get), False
    return hint, False


# ---------------------------------------------------------------------------
# Kolon Havuzu dosyası (yerleşimi bilinen)
# ---------------------------------------------------------------------------
def _near(px, color, tol=60) -> np.ndarray:
    return np.abs(px.astype(int) - np.array(color)).sum(axis=-1) < tol


def is_native(img: Image.Image) -> bool:
    if img.width < 600 or not 0.3 < img.height / img.width < 6:
        return False
    k = img.width / W
    band = np.asarray(img)[int(4 * k):max(int(10 * k), int(4 * k) + 1)]
    return bool(_near(band, AMBER, 90).mean() > 0.95)


def _digits(a: np.ndarray, cx: int, cy: int, hw: int, hh: int) -> np.ndarray:
    """Topun içini beyaz zeminde koyu yazıya çevirir (dolu top ya da halka fark etmez)."""
    c = a[cy - hh:cy + hh + 1, cx - hw:cx + hw + 1].astype(int)
    bg = np.median(c.reshape(-1, 3), axis=0)
    d = np.abs(c - bg).sum(axis=-1)
    return (255 - np.clip(d * 255 / max(d.max(), 200), 0, 255)).astype(np.uint8)


def _strip(a: np.ndarray, xs: List[int], cy: int, hw: int, hh: int) -> np.ndarray:
    """Bir satırın toplarını '1 - 5 - 6' gibi tek yazı şeridine dizer."""
    from PIL import ImageDraw
    scale, gap = 1.6, 34
    w, h = int((2 * hw + 1) * scale), int((2 * hh + 1) * scale)
    out = Image.new("L", (gap + len(xs) * (w + gap), h + 12), 255)
    d = ImageDraw.Draw(out)
    for i, cx in enumerate(xs):
        x = gap + i * (w + gap)
        out.paste(Image.fromarray(_digits(a, cx, cy, hw, hh)).resize((w, h), Image.LANCZOS), (x, 6))
        if i:
            d.text((x - gap // 2, h // 2 + 6), "-", font=font("bold", 30), fill=0, anchor="mm")
    return np.asarray(out.convert("RGB"))


def _trim(crop: np.ndarray) -> np.ndarray:
    """Yazının çevresindeki boşluğu atar; uzun boş şeritte tanıma sondaki harfleri kaçırıyor."""
    ink = np.argwhere(crop.min(axis=-1) < 140)
    if not len(ink):
        return crop
    (y0, x0), (y1, x1) = ink.min(axis=0), ink.max(axis=0)
    return crop[max(y0 - 8, 0):y1 + 9, max(x0 - 10, 0):x1 + 11]


def scan_native(img: Image.Image) -> Optional[dict]:
    img = img.resize((W, round(img.height * W / img.width)), Image.LANCZOS) if img.width != W else img
    a = np.asarray(img)
    title, name = _recognize([_trim(a[58:130, MARGIN - 10:900]), _trim(a[130:182, MARGIN - 10:W - MARGIN])])
    t = fold(title)
    game = "superloto" if "loto" in t else "sanstopu" if "topu" in t else None
    if not game or "kupon" not in t:
        return None
    result = "sonuc" in t
    pick, top, bonus_max = RULES[game]
    if result:
        first, row_h, r, xs, hw, hh = R_HEADER_H, R_ROW_H, R_BALL // 2, [], 14, 11
        x = MARGIN + 80 + r
        for i in range(pick):
            xs.append(x + i * (R_BALL + 14))
        if bonus_max:
            xs.append(x + pick * (R_BALL + 14) + 20)
    else:
        first, row_h, r, hw, hh = HEADER_H, ROW_H, BALL // 2, 17, 12
        x = MARGIN + 90 + r
        xs = [x + i * (BALL + 18) for i in range(pick)]
        if bonus_max:
            xs.append(x + pick * (BALL + 18) + 42)
    centers = []
    cy = first + row_h // 2
    while cy + row_h // 2 < a.shape[0] - FOOTER_H + 20 and len(centers) < MAX_ROWS:
        rim = a[cy - 1:cy + 2, xs[0] - r + 1:xs[0] - r + 4]  # topun sol kenarı: satır var mı
        if a[cy - 8:cy + 9, xs[0] - r - 6:xs[0] - r - 3].mean() - rim.mean() < 30:
            break
        centers.append(cy)
        cy += row_h
    if not centers:
        return None
    balls = _recognize([_strip(a, xs, c, hw, hh) for c in centers])
    texts = [] if result else _recognize([a[c - 22:c + 23, W - MARGIN - 270:W - MARGIN + 10] for c in centers])

    def from_balls(s):
        ns = [int(x) for x in re.findall(r"\d+", normalize(s))]
        if len(ns) != len(xs):
            return None
        main, bonus = ns[:pick], (ns[pick] if bonus_max else None)
        good = len(set(main)) == pick and all(1 <= n <= top for n in main) and main == sorted(main) \
            and (not bonus_max or 1 <= bonus <= bonus_max)
        return {"numbers": main, "bonus": bonus, "ok": True, "text": s} if good else None
    rows = []
    for i, s in enumerate(balls):
        ball, text = from_balls(s), parse_line(texts[i], game) if texts else None
        same = ball and text and (ball["numbers"], ball["bonus"]) == (text["numbers"], text["bonus"])
        # Toplar büyük ve net; yandaki küçük yazı düşük kalitede bozulur. İkisi de geçerli ama farklıysa kullanıcı baksın.
        best = ball or text
        sure = bool(ball) and (same or not (text and text["ok"]))
        rows.append({**(best or {"numbers": [None] * pick, "bonus": None, "text": s[:80]}), "ok": sure})
    return {"game": game, "name": name.strip()[:80] or None, "rows": rows}


# ---------------------------------------------------------------------------
# Genel tarama (bayi kuponu, el yazısı, fotoğraf)
# ---------------------------------------------------------------------------
def _group(boxes: np.ndarray) -> List[List[int]]:
    """Kutuları, fotoğraf hafif eğik olsa da, satırlara ayırır."""
    wide = boxes[:, 1] - boxes[:, 0]
    long = np.linalg.norm(wide, axis=1) >= np.median(np.linalg.norm(wide, axis=1))
    slope = np.median(wide[long, 1] / np.maximum(wide[long, 0], 1))
    c = boxes.mean(axis=1)
    y = c[:, 1] - slope * c[:, 0]
    h = np.linalg.norm(boxes[:, 3] - boxes[:, 0], axis=1)
    lines: List[List[int]] = []
    for i in np.argsort(y):
        if lines and y[i] - np.mean([y[j] for j in lines[-1]]) < 0.55 * np.median([h[j] for j in lines[-1]] + [h[i]]):
            lines[-1].append(int(i))
        else:
            lines.append([int(i)])
    return [sorted(line, key=lambda j: c[j, 0]) for line in lines]


def _respace(crop: np.ndarray, text: str) -> str:
    """'41426354749' gibi boşlukları yutulmuş okumada boşlukları görüntüdeki harf aralıklarından geri koyar."""
    def reads(t):
        return any((parse_line(t, game) or {}).get("ok") for game in RULES)
    chars = normalize(text).replace(" ", "")
    if not re.search(r"\d{3}", normalize(text)) or reads(text):
        return text
    g = crop.min(axis=-1).astype(int)
    paper, ink = np.percentile(g, 80), np.percentile(g, 1)
    if paper - ink < 40:
        return text
    m = max(1, g.shape[0] // 10)
    cols = ((g[m:-m] < (paper + ink) / 2).sum(axis=0) > 0).astype(int)
    edge = np.flatnonzero(np.diff(np.concatenate([[0], cols, [0]])))
    runs = edge.reshape(-1, 2)
    if len(runs) != len(chars) or len(runs) < 4:  # bitişik ya da kopuk harf: eşleştirilemez
        return text
    gaps = runs[1:, 0] - runs[:-1, 1]
    order = np.sort(gaps)
    jump = int(np.argmax(order[1:] / np.maximum(order[:-1], 1)))
    if order[jump + 1] < 1.6 * max(order[jump], 1):
        return text
    limit = (order[jump] + order[jump + 1]) / 2
    spaced = chars[0] + "".join((" " if gap > limit else "") + c for gap, c in zip(gaps, chars[1:]))
    whole = [parse_line(t, "sanstopu") for t in (spaced, text)]
    better = whole[0] and (not whole[1] or whole[0]["numbers"].count(None) < whole[1]["numbers"].count(None))
    return spaced if reads(spaced) or better else text


def scan_photo(img: Image.Image) -> List[List[str]]:
    img = img.copy()
    img.thumbnail((OCR_SIDE, OCR_SIDE), Image.LANCZOS)
    if max(img.size) < 700:
        k = 700 / max(img.size)
        img = img.resize((round(img.width * k), round(img.height * k)), Image.LANCZOS)
    bgr = np.asarray(ImageOps.expand(img, 20, "white"))[:, :, ::-1].copy()
    e = engine()
    boxes, _ = e.auto_text_det(bgr)
    if not boxes:
        return []
    boxes = np.array(boxes[:MAX_BOXES], dtype=np.float32)
    crops = [c[:, :, ::-1] for c in e.get_crop_img_list(bgr, boxes)]
    lines = _group(boxes)
    text: Dict[int, str] = {}

    def read(ids):
        ids = [i for i in ids if i not in text]
        text.update((i, _respace(crops[i], t)) for i, t in zip(ids, _recognize([crops[i] for i in ids])))
    # Tek tek toplar yerine önce geniş parçalar: kolonu zaten veren satırın geri kalanı okunmaz
    read([i for i, c in enumerate(crops) if c.shape[1] > 2.2 * c.shape[0]])

    def solved(line):
        return any((parse_line(text[i], g) or {}).get("ok") for i in line if i in text for g in RULES)
    read([i for line in lines if not solved(line) for i in line])
    return [[text[i] for i in line if text.get(i)] for line in lines]


def _own_name(lines: List[List[str]]) -> Optional[str]:
    """Basılmış bir Kolon Havuzu kuponunun fotoğrafı: ad, 'Şans Topu Kuponu' başlığının altındaki satırdır."""
    joined = [" ".join(x) for x in lines]
    if not any("kolonhavuzu" in fold(x) for x in joined):
        return None
    for i, x in enumerate(joined[:-1]):
        if guess_game(x) and "kupon" in fold(x):
            for nxt in joined[i + 1:i + 3]:
                if fold(nxt) not in ("taslak", "kolonhavuzu", ""):
                    return nxt.strip()[:80]
    return None


# ---------------------------------------------------------------------------
# Dosya
# ---------------------------------------------------------------------------
def _open(data: bytes) -> dict:
    """→ {pages, title, embedded, text}"""
    if data[:1024].lstrip().startswith(b"%PDF"):
        try:
            import pypdfium2 as pdfium
        except ImportError:
            raise ScanError("PDF okuma bu sunucuda kurulu değil (pip install -r requirements.txt).")
        try:
            pdf = pdfium.PdfDocument(data)
            meta = pdf.get_metadata_dict()
            embedded = read_embedded(meta.get("Keywords"))
            out = {"pages": [], "title": meta.get("Title") if meta.get("Author") == APP_NAME else None,
                   "embedded": embedded, "text": []}
            for i in range(0 if embedded else min(len(pdf), MAX_PAGES)):
                page = pdf[i]
                w, h = page.get_size()
                if not 0.1 < h / w < 8:
                    continue
                out["pages"].append(page.render(scale=W / w).to_pil().convert("RGB"))
                out["text"] += page.get_textpage().get_text_bounded().splitlines()[:2000]
            return out
        except Exception:
            raise ScanError("PDF açılamadı; dosya bozuk ya da şifreli olabilir.")
    try:
        img = Image.open(io.BytesIO(data), formats=("JPEG", "PNG", "WEBP"))
        if img.width * img.height > MAX_PIXELS:
            raise ScanError("Görsel çok büyük (en fazla 40 megapiksel).")
        img.load()
        comment = img.info.get("comment")
        embedded = read_embedded(comment or img.info.get("kolon-havuzu"))
        img = ImageOps.exif_transpose(img)
        if img.mode in ("RGBA", "LA", "P"):
            rgba = img.convert("RGBA")
            img = Image.new("RGB", rgba.size, "white")
            img.paste(rgba, mask=rgba.getchannel("A"))
        return {"pages": [img.convert("RGB")], "title": None, "embedded": embedded, "text": []}
    except ScanError:
        raise
    except Exception:
        raise ScanError("Dosya okunamadı. PDF, PNG ya da JPG seçin.")


def _answer(source, game, certain, name, rows: Dict[str, List[dict]]) -> dict:
    return {"source": source, "game": game, "game_certain": certain, "name": name, "rows": rows}


def read_ticket(lines: List[str]) -> Dict[str, str]:
    """Biletten yalnızca adıyla yazılmış bilgiler: çekiliş tarihi, tutar, kupon no. Birden çok farklı değer varsa boş bırakılır."""
    found: Dict[str, set] = {"date": set(), "paid": set(), "coupon_no": set()}
    for i, line in enumerate(lines):
        t, f = normalize(line), fold(line)
        if "cekilis" in f:
            for near in (t, normalize(lines[i + 1]) if i + 1 < len(lines) else ""):
                dates = re.findall(r"(?<!\d)(\d{1,2})\s*[./-]\s*(\d{1,2})\s*[./-]\s*(20\d\d)(?!\d)", near)
                if dates:
                    found["date"] |= {f"{int(d):02d}.{int(m):02d}.{y}" for d, m, y in dates}
                    break
        if "tutar" in f or "toplam" in f:
            found["paid"] |= set(re.findall(r"(?<![\d.,])\d[\d.]*,\d{2}(?!\d)", t))
        m = re.search(r"(?:kupon|bilet|seri)\s*(?:no|numaras[ıi])\W*(\d[\d -]{4,38}\d)", t, re.I)
        if m:
            found["coupon_no"].add(re.sub(r"\s+", "", m[1]))
    return {k: v.pop() for k, v in found.items() if len(v) == 1}


def scan(data: bytes, hint: str = "sanstopu", rotate: int = 0, details: bool = False) -> dict:
    doc = _open(data)
    if doc["embedded"]:
        e = doc["embedded"]
        rows = [{"numbers": c["main_numbers"], "bonus": c.get("bonus_number"), "ok": True, "text": ""} for c in e["columns"]]
        return _answer("embedded", e["game"], True, e["name"], {e["game"]: rows})
    pages = [p.rotate(-rotate, expand=True) if rotate else p for p in doc["pages"]]

    if pages and all(map(is_native, pages)):
        found = [f for f in map(scan_native, pages) if f]
        if found and len({f["game"] for f in found}) == 1:
            game = found[0]["game"]
            rows = clean_rows([r for f in found for r in f["rows"]])
            return _answer("native", game, True, (doc["title"] or found[0]["name"] or "")[:80] or None, {game: rows})

    lines = [[x] for x in doc["text"] if x.strip()]
    rows = rows_from_lines(lines)
    if not any(r["ok"] for rs in rows.values() for r in rs):  # PDF'te yazı katmanı yoksa görüntüden oku
        lines = [line for p in pages[:2] for line in scan_photo(p)]
        rows = rows_from_lines(lines)
    game, certain = choose_game(rows, " ".join(p for line in lines for p in line), hint)
    out = _answer("ocr", game, certain, _own_name(lines), rows)
    return {**out, "details": read_ticket([" ".join(x) for x in lines])} if details else out
