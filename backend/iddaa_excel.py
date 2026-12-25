"""İddaa maçları için Excel şablonu ve okuma. Her satır bir maç, her oran ayrı sütun; sütunlar başlığa göre bulunur."""
import io
import re
from datetime import date, datetime, time, timedelta
from typing import Dict, List, Optional, Tuple

from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
MAX_BYTES = 5 * 1024 * 1024
MAX_ROWS = 500
MAX_COLS = 100
CUSTOM_SLOTS = 3
SHEET = "Maçlar"

INFO = [("code", "Kupon Kodu", 13), ("league", "Lig", 18), ("home", "Ev Sahibi", 22), ("away", "Deplasman", 22),
        ("match_date", "Tarih", 13), ("match_time", "Saat", 9)]
REQUIRED = ("code", "home", "away", "match_date")
ALIASES = {"kod": "code", "resmi kupon kodu": "code", "mac kodu": "code", "ev": "home", "ev sahibi takim": "home",
           "deplasman takimi": "away", "mac tarihi": "match_date", "mac saati": "match_time"}
SHORT = {"AU15": "1,5", "AU25": "2,5", "AU35": "3,5", "IYMS": "İY/MS", "IY": "İY", "CS": "ÇŞ"}


def norm(v) -> str:
    text = str(v if v is not None else "").translate(str.maketrans("İIıŞşĞğÜüÖöÇçÎîÂâ", "iiissgguuoocciiaa"))
    return re.sub(r"\s+", " ", text).strip().lower()


def odd_columns(markets: dict) -> List[Tuple[str, str, str]]:
    """(market, tahmin, başlık): 'MS 1', '2,5 Üst', 'KG Var', 'İY/MS 1/X' …"""
    return [(m, p, f"{SHORT.get(m, m)} {p}") for m, (_, picks) in markets.items() for p in picks]


def _header_index(markets: dict) -> Dict[str, tuple]:
    idx = {norm(title): ("info", key) for key, title, _ in INFO}
    idx.update({a: ("info", key) for a, key in ALIASES.items()})
    idx.update({norm(t): ("odd", m, p, t) for m, p, t in odd_columns(markets)})
    for i in range(1, CUSTOM_SLOTS + 1):
        idx[norm(f"Diğer {i} Tahmin")] = ("custom", i, "pick")
        idx[norm(f"Diğer {i} Oran")] = ("custom", i, "odd")
    return idx


def build_template(markets: dict) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = SHEET
    odds = [t for _, _, t in odd_columns(markets)]
    custom = [f"Diğer {i} {k}" for i in range(1, CUSTOM_SLOTS + 1) for k in ("Tahmin", "Oran")]
    ws.append([t for _, t, _ in INFO] + odds + custom)
    white = Font(bold=True, color="FFFFFF")
    for c in ws[1]:
        required = c.column <= len(INFO) and INFO[c.column - 1][0] in REQUIRED
        c.font, c.alignment = white, Alignment(horizontal="center", vertical="center")
        c.fill = PatternFill("solid", fgColor="B45309" if required else "475569")
    ws.row_dimensions[1].height = 24
    ws.freeze_panes = "E2"  # kod, lig ve takımlar kaydırırken görünür kalır

    last, n_info = MAX_ROWS + 1, len(INFO)
    formats = {1: "@", 5: "DD.MM.YYYY", 6: "HH:MM"}
    odd_dv = DataValidation(type="decimal", operator="between", formula1="1", formula2="1000", allow_blank=True, showErrorMessage=True,
                            errorTitle="Geçersiz oran", error="Oran 1,00 ile 1000 arasında bir sayı olmalıdır (örn. 1,85).")
    ws.add_data_validation(odd_dv)
    for i, title in enumerate([t for _, t, _ in INFO] + odds + custom, 1):
        letter = get_column_letter(i)
        is_text = title.endswith("Tahmin")
        ws.column_dimensions[letter].width = INFO[i - 1][2] if i <= n_info else 24 if is_text else 11
        fmt = formats.get(i) if i <= n_info else None if is_text else "0.00"
        if i > n_info and not is_text:
            odd_dv.add(f"{letter}2:{letter}{last}")
        if fmt:
            for row in range(2, last + 1):
                ws.cell(row, i).number_format = fmt

    info = wb.create_sheet("Açıklama")
    info.column_dimensions["A"].width = 20
    info.column_dimensions["B"].width = 90
    rows = [
        ("İddaa maç şablonu", None),
        ("Nasıl doldurulur", f"'{SHEET}' sayfasında başlığın altına her satıra bir maç yazın (en fazla {MAX_ROWS})."),
        ("Turuncu başlıklar", "Zorunlu: Kupon Kodu (yalnız rakam), Ev Sahibi, Deplasman, Tarih (GG.AA.YYYY)."),
        ("Gri başlıklar", "İsteğe bağlı: Lig, Saat (SS:DD, örn. 19:00) ve oranlar."),
        ("Oranlar", "Yalnızca kullanacağınız oranları yazın (örn. 1,85); boş hücreler atlanır."),
        ("Diğer", "Listede olmayan bahisler: 'Diğer 1 Tahmin' (örn. Korner 9,5 Üst) ve 'Diğer 1 Oran' birlikte doldurulur."),
        ("Tekrar yükleme", "Aynı tarih ve kodla kayıtlı maç yeniden eklenmez; hatalı satırlar yükleme sonunda listelenir."),
        ("Sütunlar", "Kullanmadığınız oran sütunlarını silebilir ya da sıralarını değiştirebilirsiniz; başlık adlarını değiştirmeyin."),
        ("", None),
        ("Başlık kısaltmaları", None),
    ]
    rows += [(SHORT.get(m, m), f"{label}: {', '.join(picks)}") for m, (label, picks) in markets.items()]
    for a, b in rows:
        info.append([a, b])
        info.cell(info.max_row, 1).font = Font(bold=True)
        info.cell(info.max_row, 2).alignment = Alignment(wrap_text=True, vertical="top")
    info.append([])
    info.append(["Örnek (içe aktarılmaz)"])
    info.cell(info.max_row, 1).font = Font(bold=True)
    info.append(["Kupon Kodu 12345", "Lig: Örnek Lig | Ev Sahibi: A Takımı | Deplasman: B Takımı | Tarih: 26.12.2026 | Saat: 19:00 | MS 1: 1,85 | 2,5 Üst: 2,10"])
    out = io.BytesIO()
    wb.save(out)
    return out.getvalue()


def _text(v) -> str:
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    return str(v if v is not None else "").strip()


def _date(v) -> str:
    if isinstance(v, datetime):
        return v.date().isoformat()
    if isinstance(v, date):
        return v.isoformat()
    text = _text(v)
    for fmt in ("%d.%m.%Y", "%d/%m/%Y", "%Y-%m-%d"):
        try:
            return datetime.strptime(text, fmt).date().isoformat()
        except ValueError:
            pass
    raise ValueError(f"Tarih okunamadı: {text[:20]} (GG.AA.YYYY yazın)")


def _time(v) -> Optional[str]:
    if isinstance(v, (datetime, time)):
        return v.strftime("%H:%M")
    if isinstance(v, (int, float)) and 0 <= v < 1:  # Excel saat kesri
        v = timedelta(days=v)
    if isinstance(v, timedelta):
        minutes = round(v.total_seconds() / 60)
        return f"{minutes // 60 % 24:02d}:{minutes % 60:02d}"
    m = re.fullmatch(r"(\d{1,2})[:.](\d{2})(?::\d{2})?", v.strip()) if isinstance(v, str) else None
    if m and int(m[1]) < 24 and int(m[2]) < 60:
        return f"{int(m[1]):02d}:{m[2]}"
    raise ValueError(f"Saat okunamadı: {_text(v)[:20]} (SS:DD yazın, örn. 19:00)")


def _odd(v, title: str) -> float:
    if isinstance(v, (datetime, date, time, timedelta)):
        raise ValueError(f"{title}: Excel oranı tarih/saat olarak algılamış; oranı virgülle yazın (örn. 1,85)")
    if isinstance(v, (int, float)) and not isinstance(v, bool):
        return float(v)
    text = _text(v).replace(",", ".")
    if not re.fullmatch(r"\d+(\.\d+)?", text):
        raise ValueError(f"{title}: geçersiz oran ({_text(v)[:20]})")
    return float(text)


def _blank(v) -> bool:
    return v is None or str(v).strip() == ""


def parse_row(row: tuple, cols: Dict[int, tuple]) -> dict:
    """Satırı maç gövdesine çevirir; sorun varsa Türkçe ValueError."""
    body: dict = {"predictions": []}
    custom: Dict[int, dict] = {}
    for i, target in cols.items():
        v = row[i] if i < len(row) else None
        if _blank(v):
            continue
        if target[0] == "info":
            key = target[1]
            body[key] = _date(v) if key == "match_date" else _time(v) if key == "match_time" else _text(v)
        elif target[0] == "odd":
            body["predictions"].append({"market": target[1], "pick": target[2], "odd": _odd(v, target[3])})
        else:
            custom.setdefault(target[1], {})[target[2]] = _text(v) if target[2] == "pick" else _odd(v, f"Diğer {target[1]} Oran")
    titles = {key: title for key, title, _ in INFO}
    missing = [titles[k] for k in REQUIRED if not body.get(k)]
    if missing:
        raise ValueError(f"Eksik: {', '.join(missing)}")
    if not re.fullmatch(r"[0-9]{1,10}", body["code"]):
        raise ValueError("Kupon kodu yalnızca rakamlardan oluşmalı (en fazla 10 hane)")
    for i, c in sorted(custom.items()):
        if len(c) != 2:
            raise ValueError(f"Diğer {i}: tahmin ve oran birlikte yazılmalı")
        body["predictions"].append({"market": "DIGER", **c})
    return body


def read_rows(data: bytes, markets: dict) -> Tuple[List[tuple], List[str]]:
    """([(excel_satır_no, kısa_metin, gövde | None, hata | None)], tanınmayan başlıklar)"""
    try:
        wb = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
    except Exception:
        raise ValueError("Dosya okunamadı. Lütfen .xlsx biçiminde bir Excel dosyası yükleyin.")
    try:
        ws = wb[SHEET] if SHEET in wb.sheetnames else wb.worksheets[0]
        index, cols, unknown, out = _header_index(markets), None, [], []
        for no, row in enumerate(ws.iter_rows(values_only=True, max_col=MAX_COLS), 1):
            if all(_blank(v) for v in row):
                continue
            if cols is None:
                found: Dict[int, tuple] = {}
                for i, v in enumerate(row):
                    target = index.get(norm(v))
                    if target and target not in found.values():
                        found[i] = target
                if not all(("info", k) in found.values() for k in REQUIRED):
                    if no > 10:
                        break
                    continue
                cols = found
                unknown = [_text(v)[:40] for i, v in enumerate(row) if i not in found and not _blank(v)]
                continue
            if len(out) >= MAX_ROWS:
                raise ValueError(f"Bir dosyada en fazla {MAX_ROWS} maç yüklenebilir.")
            text = " ".join(_text(row[i])[:40] for i, t in cols.items() if t in (("info", "code"), ("info", "home"), ("info", "away")) and i < len(row)).strip()
            try:
                out.append((no, text, parse_row(row, cols), None))
            except ValueError as e:
                out.append((no, text, None, str(e)))
        if cols is None:
            raise ValueError("Başlık satırı bulunamadı (Kupon Kodu, Ev Sahibi, Deplasman, Tarih). Lütfen şablonu kullanın.")
        return out, unknown
    finally:
        wb.close()
