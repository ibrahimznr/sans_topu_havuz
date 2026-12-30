"""Harcama Günlüğüm toplu içe aktarma: CSV / Excel / yapıştırılan tablo okuma, satır doğrulama, tekrar bulma. Veritabanına dokunmaz.

Okuma adımı hücreleri yazıldığı gibi (metin) verir; anlamlandırma tek yerde, parse_row içindedir. Okunamayan ya da iki
anlama gelebilen değer tahmin edilmez, hata olarak döner.
"""
import csv
import io
import re
from datetime import date, datetime
from typing import Dict, List, Optional, Tuple

from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.worksheet.datavalidation import DataValidation

import plays as pl

MAX_BYTES = 5 * 1024 * 1024
MAX_ROWS = 500
MAX_LINES = 20_000   # boş satırlar dahil taranan en fazla satır
MAX_COLUMNS = 100    # bir kayıttaki kolon
SHEET = "Kayıtlar"
FIELDS = ("date", "game", "paid", "coupon_no", "column_count", "won", "columns")
TITLES = {"date": "Çekiliş tarihi", "game": "Oyun", "paid": "Ödenen tutar", "coupon_no": "Kupon no",
          "column_count": "Kolon sayısı", "won": "İkramiye", "columns": "Kolonlar"}
REQUIRED = ("date", "game", "paid")
RULES = {"sanstopu": (5, 34, 14), "superloto": (6, 60, None)}  # sayı adedi, en büyük sayı, artı top


def norm(v) -> str:
    text = str(v if v is not None else "").translate(str.maketrans("İIıŞşĞğÜüÖöÇçÎîÂâ", "iiissgguuoocciiaa"))
    text = re.sub(r"\((tl|₺)\)", " ", text.lower())
    return re.sub(r"[\s_.:]+", " ", text).strip()


HEADERS = {norm(t): f for f, t in TITLES.items()}
HEADERS.update({"tarih": "date", "cekilis": "date", "tutar": "paid", "odenen": "paid", "harcanan": "paid", "harcama": "paid",
                "kupon numarasi": "coupon_no", "bilet no": "coupon_no", "kolon adedi": "column_count", "kolon": "column_count",
                "kazanc": "won", "kazanilan": "won", "ikramiye tutari": "won", "kazanilan tutar": "won"})
GAMES = {norm(label): g for g, label in pl.GAME_LABELS.items() if g != "diger"}
GAMES.update({"sanstopu": "sanstopu", "superloto": "superloto", "sayisal loto": "sayisal", "cilgin sayisal": "sayisal",
              "onnumara": "onnumara", "10 numara": "onnumara", "millipiyango": "millipiyango", "kazikazan": "kazikazan", "iddia": "iddaa"})


# ---------- Değerler ----------
def parse_day(text: str) -> str:
    m = re.fullmatch(r"(\d{1,2})[./-](\d{1,2})[./-](\d{4})(?:[ T]00:00(?::00)?)?", text)
    iso = re.fullmatch(r"(\d{4})-(\d{2})-(\d{2})(?:[ T]00:00(?::00)?)?", text)
    if m:
        text = f"{m[3]}-{int(m[2]):02d}-{int(m[1]):02d}"
    elif iso:
        text = text[:10]
    else:
        raise ValueError("Tarih okunamadı. GG.AA.YYYY yazın, örn. 30.12.2026")
    return pl.check_day(text)


def parse_amount(text: str) -> int:
    """Kuruş. '1.250,50', '1250,5', '1250.50', '1.250' ve '1,250.50' okunur; '1,250' iki anlama geldiği için reddedilir."""
    t = re.sub(r"\s|TL|₺", "", text, flags=re.I)
    if re.fullmatch(r"\d{1,3}(\.\d{3})+(,\d{1,2})?|\d+(,\d{1,2})?", t):
        t = t.replace(".", "").replace(",", ".")
    elif re.fullmatch(r"\d{1,3}(,\d{3})+\.\d{1,2}", t):
        t = t.replace(",", "")
    elif not re.fullmatch(r"\d+\.\d{1,2}", t):
        raise ValueError("Tutar okunamadı. Örnek: 1.250,50")
    if len(t) > 15 or pl.kurus(t) > pl.MAX_AMOUNT * 100:
        raise ValueError("Tutar en fazla 100.000.000 TL olabilir.")
    return pl.kurus(t)


def parse_columns(text: str, game: str) -> List[dict]:
    """'6-7-18-21-29+13; 3-4-10-21-24+6' → kolonlar"""
    if game not in RULES:
        raise ValueError("Kolonlar yalnızca Şans Topu ve Süper Loto için okunur. Bu oyunda boş bırakın.")
    pick, top, bonus_max = RULES[game]
    example = "6-7-18-21-29+13" if bonus_max else "3-17-25-38-44-60"
    out = []
    parts = [p.strip() for p in re.split(r"[;|\n]+", text) if p.strip()]
    if len(parts) > MAX_COLUMNS:
        raise ValueError(f"Bir kayıtta en fazla {MAX_COLUMNS} kolon olabilir.")
    for i, part in enumerate(parts, 1):
        if "?" in part:
            raise ValueError(f"{i}. kolonda okunamayan sayı var (?). Kupona bakıp yazın.")
        m = re.fullmatch(r"(\d{1,2}(?:\s*[-,\s]\s*\d{1,2})*)(?:\s*\+\s*(\d{1,2}))?", part)
        if not m or bool(m[2]) != bool(bonus_max):
            raise ValueError(f"{i}. kolon okunamadı. Örnek: {example}")
        nums = [int(n) for n in re.findall(r"\d+", m[1])]
        if len(nums) != pick or len(set(nums)) != pick or min(nums) < 1 or max(nums) > top:
            raise ValueError(f"{i}. kolonda 1-{top} arasında {pick} farklı sayı olmalı.")
        if bonus_max and not 1 <= int(m[2]) <= bonus_max:
            raise ValueError(f"{i}. kolonda artı top 1-{bonus_max} arasında olmalı.")
        out.append({"main_numbers": sorted(nums), **({"bonus_number": int(m[2])} if bonus_max else {})})
    return out


def column_text(columns: List[dict]) -> str:
    return "; ".join("-".join(map(str, c["main_numbers"])) + (f"+{c['bonus_number']}" if c.get("bonus_number") else "") for c in columns)


def parse_row(row: dict) -> Tuple[dict, Dict[str, str]]:
    """Metin hücreler → (kayıt alanları, {alan: hata}). Hatalı alan kayıt alanlarında yer almaz."""
    cell = {k: str(row.get(k) or "").strip() for k in (*FIELDS, "game_name")}
    out, errors = {}, {}

    def read(key, fn, to=None):
        if cell[key]:
            try:
                out[to or key] = fn(cell[key])
            except ValueError as e:
                errors[key] = str(e)
        elif key in REQUIRED:
            errors[key] = f"{TITLES[key]} yazın."

    read("date", parse_day)
    game = cell["game"]
    out["game"], out["game_name"] = game, None
    if game not in pl.GAME_LABELS:
        errors["game"] = f"“{cell['game_name'][:40]}” tanınmadı. Oyunu seçin." if cell["game_name"] else "Oyunu seçin."
    elif game == "diger":
        out["game_name"] = cell["game_name"]
        if not 1 <= len(cell["game_name"]) <= 40:
            errors["game"] = "Oyunun adını yazın (en fazla 40 karakter)."
    read("paid", parse_amount, "paid_k")
    read("won", parse_amount, "won_k")
    if out.get("paid_k") == 0 and not out.get("won_k") and "won" not in errors:
        errors["paid"] = "Ödenen tutar 0 olamaz."

    def number(v):
        v = re.sub(r"\s+", "", v).upper()
        if re.fullmatch(r"\d+[.,]\d+E\+?\d+", v):
            raise ValueError("Excel numarayı kısaltmış. Hücreyi metin yapıp numarayı tam yazın.")
        if len(v) > 40:
            raise ValueError("Kupon no en fazla 40 karakter olabilir.")
        return v
    read("coupon_no", number)

    def count(v):
        if not re.fullmatch(r"\d{1,5}", v) or not 1 <= int(v) <= 10_000:
            raise ValueError("Kolon sayısı 1-10.000 arasında bir tam sayı olmalı.")
        return int(v)
    read("column_count", count)
    if cell["columns"] and "game" not in errors:
        read("columns", lambda v: parse_columns(v, game))
    cols = out.setdefault("columns", [])
    if cols:
        if out.get("column_count", len(cols)) != len(cols):
            errors["column_count"] = f"Kolon sayısı {out['column_count']}, yazılan kolon {len(cols)}."
        out["column_count"] = len(cols)
    out.setdefault("column_count", None)
    out.setdefault("coupon_no", None)
    out["won_k"] = out.get("won_k")
    return out, errors


# ---------- Tekrarlar ----------
def same_key(d: dict) -> tuple:
    return d["date"], d["game"], (d.get("game_name") or "").casefold(), pl.kurus(d["paid"])


def column_set(d: dict) -> tuple:
    return tuple(sorted((tuple(c["main_numbers"]), c.get("bonus_number") or 0) for c in d.get("columns") or []))


def judge(rows: List[dict], existing: List[dict]) -> List[dict]:
    """Her satır için {status, errors, note, doc}. status: ready | error | unsure | ask | skip

    Kupon no aynıysa atlanır. İki taraftan birinde numara yoksa tarih + oyun + tutar + kolonlar karşılaştırılır; kolonlar
    birinde hiç yazılmamışsa ayırt edilemeyeceği için yine sorulur. Numaraları farklı iki kupon tekrar sayılmaz.
    """
    numbers = {d["coupon_no"]: "Bu kupon no günlükte kayıtlı." for d in existing if d.get("coupon_no")}
    keys: Dict[tuple, list] = {}
    for d in existing:
        keys.setdefault(same_key(d), []).append((d.get("coupon_no"), column_set(d), "Günlükte aynı tarih, oyun ve tutarda bir kayıt var."))
    out = []
    for i, row in enumerate(rows, 1):
        v, errors = parse_row(row)
        unsure = set(row.get("unsure") or [])
        res = {"status": "ready", "errors": errors, "note": None, "doc": None}
        out.append(res)
        no = v["coupon_no"]
        if row.get("decision") == "skip":
            res.update(status="skip", note="Siz atladınız.")
            continue
        if no in numbers and "coupon_no" not in unsure:
            res.update(status="skip", note=numbers[no])
            continue
        if errors:
            res["status"] = "error"
            continue
        doc = {k: v[k] for k in ("date", "game", "game_name", "coupon_no", "columns", "column_count")}
        doc.update(paid=pl.tl(v["paid_k"]), won=None if v["won_k"] is None else pl.tl(v["won_k"]))
        res["doc"] = doc
        if unsure:
            res["status"] = "unsure"
            continue
        key, cols = same_key(doc), column_set(doc)
        twin = next((note for n, c, note in keys.get(key, []) if not (no and n) and (c == cols or not c or not cols)), None)
        if twin and row.get("decision") != "add":
            res.update(status="ask", note=twin)
            continue
        if no:
            numbers[no] = f"{i}. satırla aynı kupon no."
        keys.setdefault(key, []).append((no, cols, f"{i}. satırla aynı tarih, oyun ve tutar."))
    return out


# ---------- Okuma ----------
def _cell(v) -> str:
    if isinstance(v, datetime):
        return v.strftime("%d.%m.%Y") if not (v.hour or v.minute) else v.strftime("%d.%m.%Y %H:%M")
    if isinstance(v, date):
        return v.strftime("%d.%m.%Y")
    if isinstance(v, float):  # Excel sayısı: ondalık ayırıcı virgül yazılır, 1250.5 → 1250,5
        v = int(v) if v.is_integer() else f"{round(v, 6):f}".rstrip("0").replace(".", ",")
    return str(v if v is not None else "").strip()


def raw_row(cells: Dict[str, str], unsure=()) -> dict:
    """Okunan hücreler; oyun adı koda çevrilir, tanınmazsa boş kalır ve yazılan ad game_name'de saklanır."""
    out = {k: cells.get(k, "")[:10_000] for k in FIELDS}
    name = out["game"]
    out["game"], out["game_name"] = GAMES.get(norm(name), ""), ""
    if not out["game"]:
        other = re.fullmatch(r"\s*di[ğg]er\s*[:/-]\s*(.+)", name, re.I)
        out["game"], out["game_name"] = ("diger", other[1].strip()) if other else ("", name)
    return {**out, "unsure": list(unsure)}


def _table(lines, strict_width: bool = False) -> dict:
    """lines: (satır no, hücreler). Başlık ilk 10 dolu satırda aranır; yoksa satırlar şablon sırasındaysa öyle okunur."""
    cols, width, unknown, rows, tried, notes = None, 0, [], [], 0, []
    for no, cells in lines:
        if not any(cells):
            continue
        if cols is None:
            found = {}
            for i, c in enumerate(cells):
                f = HEADERS.get(norm(c))
                if f and f not in found.values():
                    found[i] = f
            if set(REQUIRED) <= set(found.values()):
                cols, width = found, len(cells)
                unknown = [c[:40] for i, c in enumerate(cells) if c and i not in found]
                continue
            first = raw_row(dict(zip(FIELDS, cells)))
            if tried == 0 and not strict_width and first["game"] and not {"date", "paid"} & set(parse_row(first)[1]):
                cols, width = dict(enumerate(FIELDS)), len(FIELDS)
                notes.append("Başlık satırı yok; sütunlar şablondaki sırayla okundu.")
            else:
                tried += 1
                if tried >= 10:
                    break
                continue
        if len(rows) >= MAX_ROWS:
            raise ValueError(f"Bir seferde en fazla {MAX_ROWS} satır aktarılabilir.")
        if not strict_width and cols.get(width - 1) == "columns" and any(cells[width:]):
            # Noktalı virgüllü dosyada tırnaksız "…+13; …+6": son sütunun taşan hücreleri yine kolonlardır
            cells = [*cells[:width - 1], "; ".join(c for c in cells[width - 1:] if c)]
        row = raw_row({f: cells[i] for i, f in cols.items() if i < len(cells)})
        # Virgülle ayrılmış dosyada tırnaksız 1.250,50 iki hücreye bölünür; kaymış değerler doğruymuş gibi gösterilmez
        if (strict_width and len(cells) != width) or any(cells[width:]):
            row["unsure"] = [f for f in FIELDS if row[f]]
            row["warning"] = "Hücre sayısı başlıktan farklı, değerler kaymış olabilir."
        rows.append({**row, "source": f"{no}. satır"})
    if cols is None:
        raise ValueError("Başlık satırı bulunamadı (Çekiliş tarihi, Oyun, Ödenen tutar). Lütfen şablonu kullanın.")
    if not rows:
        raise ValueError("Başlığın altında kayıt bulunamadı.")
    if unknown:
        notes.append(f"Kullanılmayan sütunlar: {', '.join(unknown)}.")
    return {"rows": rows, "notes": notes}


def read_text(text: str) -> dict:
    """CSV ya da Excel'den kopyalanan tablo. Ayırıcı (sekme ; , |) en çok başlığı ya da sütunu ayıran seçilir."""
    text = text.lstrip("\ufeff")
    head = next((x for x in text.splitlines() if x.strip()), "")

    def score(d):
        cells = next(csv.reader([head], delimiter=d), [])
        return sum(norm(c) in HEADERS for c in cells), len(cells)
    delimiter = max("\t;|,", key=score)
    if score(delimiter)[1] < 2:
        raise ValueError("Tablo okunamadı. Sütunlar noktalı virgül, sekme ya da virgülle ayrılmış olmalı.")
    reader = csv.reader(io.StringIO(text, newline=""), delimiter=delimiter)
    lines = []
    try:
        for cells in reader:
            lines.append((reader.line_num, [c.strip() for c in cells]))
            if len(lines) > MAX_LINES:
                raise ValueError("Dosyada çok fazla satır var.")
    except csv.Error:
        raise ValueError("Dosya okunamadı. Kapanmamış tırnak olabilir.")
    return _table(lines, strict_width=delimiter == ",")


def read_file(data: bytes, name: str) -> dict:
    if data[:4] == b"PK\x03\x04":
        try:
            wb = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
        except Exception:
            raise ValueError("Excel dosyası açılamadı; bozuk ya da şifreli olabilir.")
        try:
            ws = wb[SHEET] if SHEET in wb.sheetnames else wb.worksheets[0]
            return _table((no, [_cell(v) for v in row]) for no, row in enumerate(ws.iter_rows(values_only=True, max_col=60, max_row=MAX_LINES), 1))
        finally:
            wb.close()
    if data[:4] == b"\xd0\xcf\x11\xe0" or name.lower().endswith(".xls"):
        raise ValueError("Eski .xls biçimi okunmaz. Dosyayı .xlsx ya da .csv olarak kaydedin.")
    for enc in (["utf-16"] if data[:2] in (b"\xff\xfe", b"\xfe\xff") else ["utf-8-sig", "cp1254"]):
        try:
            text = data.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    else:
        raise ValueError("Dosya okunamadı. CSV ya da .xlsx yükleyin.")
    if "\x00" in text:
        raise ValueError("Dosya okunamadı. CSV ya da .xlsx yükleyin.")
    return read_text(text)


def from_scan(scan: dict) -> dict:
    """Kupon taramasından satır. Taramada olmayan tarih ve tutar boş kalır; yazı tanımayla okunan her alan kontrol ister."""
    details = scan.get("details") or {}
    read = scan["rows"].get(scan["game"]) or []
    cells = {"columns": "; ".join("-".join("?" if n is None else str(n) for n in r["numbers"])
                                  + ("" if scan["game"] == "superloto" else f"+{r['bonus'] or '?'}") for r in read), **details}
    unsure = [*details]
    if read and (scan["source"] == "ocr" or not all(r["ok"] for r in read)):
        unsure.append("columns")
    if not scan["game_certain"] and read:
        unsure.append("game")
    row = raw_row(cells, unsure)
    row["game"], row["game_name"] = (scan["game"] if read or scan["game_certain"] else ""), ""
    if not read:
        row["warning"] = "Kolon okunamadı. Tarih ve tutarı yazarsanız yalnızca harcama olarak eklenir."
    return {**row, "name": scan.get("name") or ""}


# ---------- Şablon ----------
def build_template() -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = SHEET
    ws.append([TITLES[f] for f in FIELDS])
    widths = (16, 22, 16, 20, 14, 14, 60)
    formats = ("DD.MM.YYYY", None, "#,##0.00", "@", "0", "#,##0.00", "@")
    for c, f, w, fmt in zip(ws[1], FIELDS, widths, formats):
        c.font, c.alignment = Font(bold=True, color="FFFFFF"), Alignment(horizontal="center", vertical="center")
        c.fill = PatternFill("solid", fgColor="B45309" if f in REQUIRED else "475569")
        ws.column_dimensions[c.column_letter].width = w
        for r in range(2, MAX_ROWS + 2) if fmt else ():
            ws.cell(r, c.column).number_format = fmt
    ws.row_dimensions[1].height = 24
    ws.freeze_panes = "A2"
    names = ",".join(v for k, v in pl.GAME_LABELS.items() if k != "diger")
    dv = DataValidation(type="list", formula1=f'"{names}"', allow_blank=True, showErrorMessage=False)
    ws.add_data_validation(dv)
    dv.add(f"B2:B{MAX_ROWS + 1}")

    info = wb.create_sheet("Açıklama")
    for a, b in (("Nasıl doldurulur", f"'{SHEET}' sayfasında her satıra bir kupon yazın (en fazla {MAX_ROWS})."),
                 ("Turuncu başlıklar", "Zorunlu: Çekiliş tarihi (30.12.2026), Oyun, Ödenen tutar (1.250,50)."),
                 ("Kupon no", "Aynı numaralı kupon ikinci kez eklenmez."),
                 ("İkramiye", "Kazanç yoksa 0 yazın. Boşsa ve kolonlar yazılıysa kayıtlı çekilişten hesaplanır, ikisi de yoksa bekler."),
                 ("Kolonlar", "Şans Topu: 6-7-18-21-29+13; 3-4-10-21-24+6   Süper Loto: 3-17-25-38-44-60. Boşsa yalnızca harcama eklenir."),
                 ("Başka oyun", "Listede olmayan oyunu 'Diğer: Oyunun adı' biçiminde yazın.")):
        info.append([a, b])
        info.cell(info.max_row, 1).font = Font(bold=True)
    info.append([])
    info.append(["Örnek (içe aktarılmaz)"])
    info.append([TITLES[f] for f in FIELDS])
    for r in (["30.12.2026", "Şans Topu", "30,00", "A-1001", "2", "", "6-7-18-21-29+13; 3-4-10-21-24+6"],
              ["29.12.2026", "Milli Piyango", "1.250,50", "", "", "0", ""]):
        info.append(r)
    for letter, w in zip("ABCDEFG", (24, 24, 16, 14, 14, 12, 40)):
        info.column_dimensions[letter].width = w
    out = io.BytesIO()
    wb.save(out)
    return out.getvalue()
