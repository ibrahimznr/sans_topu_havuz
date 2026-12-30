import asyncio
import io
import re
import uuid
from datetime import datetime, timezone
from typing import Callable, Dict, List, Optional

import numpy as np
from fastapi import APIRouter, File, HTTPException, UploadFile
from fastapi.responses import StreamingResponse
from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.worksheet.datavalidation import DataValidation
from pydantic import BaseModel, Field, field_validator

from plays import PRIZE_KEYS

M34 = (1 << 34) - 1
DATE_RE = re.compile(r"(\d{4}-\d{2}-\d{2})|(\d{1,2})[./](\d{1,2})[./](\d{4})")


def clean_prizes(v: Optional[dict]) -> Optional[dict]:
    """İkramiye tutarları (TL): girilmeyen kategori hiç yazılmaz, 0 kabul edilmiş sayılmaz."""
    out = {}
    for key, amount in (v or {}).items():
        if key not in PRIZE_KEYS:
            raise ValueError("Bilinmeyen ikramiye kategorisi.")
        if amount is None:
            continue
        if not 0 <= amount <= 100_000_000_000:  # NaN de buraya takılır
            raise ValueError("İkramiye tutarı 0 ya da daha büyük olmalıdır.")
        out[key] = round(amount, 2)
    return out or None


class PrizesIn(BaseModel):
    prizes: Dict[str, Optional[float]]

    _prizes = field_validator("prizes")(clean_prizes)


class DrawIn(BaseModel):
    draw_date: Optional[str] = None
    main_numbers: List[int] = Field(min_length=5, max_length=5)
    bonus_number: int = Field(ge=1, le=14)
    prizes: Optional[Dict[str, Optional[float]]] = None  # kategori → kişi başı ikramiye; isteğe bağlı

    _prizes = field_validator("prizes")(clean_prizes)

    @field_validator("main_numbers")
    @classmethod
    def check_main(cls, v):
        if any(n < 1 or n > 34 for n in v):
            raise ValueError("Ana sayılar 1-34 arasında olmalıdır.")
        if len(set(v)) != 5:
            raise ValueError("Ana sayılar birbirinden farklı olmalıdır.")
        return sorted(v)

    @field_validator("draw_date")
    @classmethod
    def check_date(cls, v):
        if v in (None, ""):
            return None
        datetime.strptime(v, "%Y-%m-%d")
        return v


class Draw(DrawIn):
    id: str
    created_at: str


class BulkIn(BaseModel):
    text: str = Field(min_length=1, max_length=200_000)


def parse_line(line: str) -> DrawIn:
    date = None
    m = DATE_RE.search(line)
    if m:
        date = m.group(1) or f"{m.group(4)}-{int(m.group(3)):02d}-{int(m.group(2)):02d}"
        line = line[:m.start()] + " " + line[m.end():]
    nums = [int(x) for x in re.findall(r"\d+", line)]
    if len(nums) != 6:
        raise ValueError("6 sayı gerekli (5 ana + 1 artı top)")
    return DrawIn(draw_date=date, main_numbers=nums[:5], bonus_number=nums[5])


XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
IMPORT_MAX_BYTES = 5 * 1024 * 1024
IMPORT_MAX_ROWS = 20_000
TEMPLATE_HEADERS = ["Tarih", "Sayı 1", "Sayı 2", "Sayı 3", "Sayı 4", "Sayı 5", "Artı Top"]


def _norm(v) -> str:
    """Türkçe büyük/küçük harf farkını yok sayan başlık karşılaştırması."""
    s = str(v or "").strip().replace("İ", "i").replace("I", "i").lower().replace("ı", "i")
    return re.sub(r"\s+", " ", s)


def _has_letters(v) -> bool:
    return isinstance(v, str) and bool(re.search(r"[^\W\d_]", v))


def _cell_text(v) -> str:
    if v is None:
        return ""
    if isinstance(v, datetime):
        return v.strftime("%Y-%m-%d")
    if isinstance(v, float) and v.is_integer():
        return str(int(v))
    return str(v).strip()


def header_map(row) -> Optional[dict]:
    """Başlık satırından sütun konumlarını bulur (şablon ve dışa aktarılan Excel aynı başlıkları kullanır)."""
    cols = {}
    for i, v in enumerate(row):
        h = _norm(v)
        if h == "tarih":
            cols.setdefault("date", i)
        elif m := re.fullmatch(r"sayi ?([1-5])", h):
            cols.setdefault(f"n{m.group(1)}", i)
        elif h in ("arti", "arti top", "arti sayi"):
            cols.setdefault("bonus", i)
    return cols if all(k in cols for k in ("n1", "n2", "n3", "n4", "n5", "bonus")) else None


def row_to_line(row, cols: Optional[dict]) -> str:
    """Excel satırını parse_line'ın okuduğu metne çevirir: 'YYYY-MM-DD n1 n2 n3 n4 n5 artı'."""
    if cols:
        cells = [row[cols["date"]] if "date" in cols and cols["date"] < len(row) else None]
        cells += [row[cols[k]] if cols[k] < len(row) else None for k in ("n1", "n2", "n3", "n4", "n5", "bonus")]
    else:
        cells = list(row)
    return " ".join(t for t in (_cell_text(v) for v in cells) if t)


def build_template() -> io.BytesIO:
    wb = Workbook()
    ws = wb.active
    ws.title = "Çekilişler"
    head_font = Font(bold=True, color="FFFFFF")
    head_fill = PatternFill("solid", fgColor="B45309")
    ws.append(TEMPLATE_HEADERS)
    for c in ws[1]:
        c.font, c.fill, c.alignment = head_font, head_fill, Alignment(horizontal="center")
    ws.freeze_panes = "A2"
    ws.column_dimensions["A"].width = 14
    for col in "BCDEFG":
        ws.column_dimensions[col].width = 10
    ws.column_dimensions["A"].number_format = "DD.MM.YYYY"
    main_dv = DataValidation(type="whole", operator="between", formula1="1", formula2="34", allow_blank=True,
                             showErrorMessage=True, errorTitle="Geçersiz sayı", error="Ana sayılar 1-34 arasında olmalıdır.")
    bonus_dv = DataValidation(type="whole", operator="between", formula1="1", formula2="14", allow_blank=True,
                              showErrorMessage=True, errorTitle="Geçersiz sayı", error="Artı top 1-14 arasında olmalıdır.")
    ws.add_data_validation(main_dv)
    ws.add_data_validation(bonus_dv)
    main_dv.add("B2:F1001")
    bonus_dv.add("G2:G1001")

    info = wb.create_sheet("Açıklama")
    info.column_dimensions["A"].width = 95
    lines = [
        ("Çekiliş Excel şablonu", True),
        ("", False),
        ("• Çekilişleri 'Çekilişler' sayfasına, başlık satırının altına satır satır yazın (her satır bir çekiliş).", False),
        ("• Tarih: GG.AA.YYYY ya da Excel tarih hücresi. İsteğe bağlıdır, boş bırakılabilir.", False),
        ("• Sayı 1 – Sayı 5: 1–34 arasında, birbirinden farklı 5 ana sayı (sıra önemli değil).", False),
        ("• Artı Top: 1–14 arasında.", False),
        ("• Aynı tarih ve sayılarla zaten kayıtlı çekiliş tekrar eklenmez; hatalı satırlar yükleme sonunda listelenir.", False),
        ("• Uygulamanın 'Excel'e Aktar' ile verdiği dosya da aynı başlıkları kullandığı için tekrar yüklenebilir.", False),
        ("", False),
        ("Örnek satırlar (bu sayfadaki örnekler içe aktarılmaz):", True),
    ]
    for text, bold in lines:
        info.append([text])
        info.cell(info.max_row, 1).font = Font(bold=bold)
    ex = info.max_row + 1
    for j, h in enumerate(TEMPLATE_HEADERS, 1):
        info.cell(ex, j, h).font = Font(bold=True)
    for k, row in enumerate([["01.06.2026", 5, 12, 23, 27, 34, 8], ["28.05.2026", 3, 9, 14, 22, 31, 2]], 1):
        for j, v in enumerate(row, 1):
            info.cell(ex + k, j, v)
    wb.active = 0
    out = io.BytesIO()
    wb.save(out)
    out.seek(0)
    return out


def read_import_rows(data: bytes) -> List[tuple]:
    """(excel_satır_no, metin) listesi döner. İlk sayfayı ('Çekilişler' varsa onu) okur."""
    try:
        wb = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
    except Exception:
        raise ValueError("Dosya okunamadı. Lütfen .xlsx biçiminde bir Excel dosyası yükleyin.")
    try:
        ws = wb["Çekilişler"] if "Çekilişler" in wb.sheetnames else wb.worksheets[0]
        cols, out = None, []
        for no, row in enumerate(ws.iter_rows(values_only=True), 1):
            if not row or all(v is None or str(v).strip() == "" for v in row):
                continue
            if any(_has_letters(v) for v in row if not isinstance(v, datetime)):
                hm = header_map(row)
                if hm:
                    cols = hm
                    continue
            out.append((no, row_to_line(row, cols)))
            if len(out) > IMPORT_MAX_ROWS:
                raise ValueError(f"En fazla {IMPORT_MAX_ROWS:,} satır yüklenebilir.".replace(",", "."))
        return out
    finally:
        wb.close()


def make_draws_router(db, state: dict, mask_of: Callable, decode: Callable) -> APIRouter:
    router = APIRouter(prefix="/api/draws")
    col = db.draws

    async def insert(d: DrawIn) -> Draw:
        same = {"draw_date": d.draw_date, "main_numbers": d.main_numbers, "bonus_number": d.bonus_number}
        existing = await col.find_one(same)
        if existing:
            if not d.prizes:
                raise ValueError("Bu çekiliş zaten kayıtlı")
            # Aynı çekiliş ikramiye tutarlarıyla yeniden girildi: ikinci kayıt açılmaz, tutarlar tamamlanır
            prizes = {**(existing.get("prizes") or {}), **d.prizes}
            return Draw(**await col.find_one_and_update({"_id": existing["_id"]}, {"$set": {"prizes": prizes}},
                                                        projection={"_id": 0}, return_document=True))
        draw = Draw(**d.model_dump(), id=str(uuid.uuid4()), created_at=datetime.now(timezone.utc).isoformat())
        await col.insert_one(draw.model_dump())
        return draw

    async def all_draws() -> List[Draw]:
        docs = await col.find({}, {"_id": 0}).to_list(None)
        draws = [Draw(**d) for d in docs]
        return sorted(draws, key=lambda d: (d.draw_date or "", d.created_at), reverse=True)

    async def batches_containing(idx: int) -> list:
        docs = await col.database.id_batches.find(
            {"ids": idx}, {"_id": 0, "id": 1, "created_at": 1, "params": 1}).to_list(20)
        return [{"id": d["id"], "created_at": d["created_at"], "count": d["params"]["count"],
                 "mean_type": d["params"]["mean_type"]} for d in docs]

    def fmt(key) -> dict:
        main, bonus = decode(key)
        return {"main_numbers": main, "bonus_number": bonus, "formatted": f"{','.join(map(str, main))}+{bonus}"}

    async def match(d: Draw, detail: bool) -> dict:
        keys = state["keys"]
        out = {"pool_size": int(keys.size), "exact_id": None, "bonus_match": False, "tiers": [], "four_matches": [], "in_id_batches": []}
        if not keys.size:
            return out
        m = mask_of(d.main_numbers)
        masks = keys & M34
        bonus_ok = (keys >> 34) == d.bonus_number
        hits = np.bitwise_count(masks & m)
        exact = np.nonzero(masks == m)[0]
        if exact.size:
            i = int(exact[0])
            out["exact_id"] = i + 1
            out["bonus_match"] = bool(bonus_ok[i])
            out["exact_combination"] = fmt(keys[i])
        for k in (5, 4, 3, 2):
            sel = hits == k
            out["tiers"].append({"hits": k, "count": int(sel.sum()), "with_bonus": int((sel & bonus_ok).sum())})
        if detail:
            idx = np.nonzero(hits == 4)[0][:200]
            out["four_matches"] = [{"id": int(i) + 1, "bonus_match": bool(bonus_ok[i]), **fmt(keys[i])} for i in idx]
            if out["exact_id"]:
                out["in_id_batches"] = await batches_containing(out["exact_id"])
        return out

    @router.post("", response_model=Draw)
    async def add_draw(d: DrawIn):
        try:
            return await insert(d)
        except ValueError as e:
            raise HTTPException(400, str(e))

    @router.post("/bulk")
    async def add_bulk(body: BulkIn):
        added, errors = 0, []
        for no, line in enumerate(body.text.splitlines(), 1):
            if not line.strip():
                continue
            try:
                await insert(parse_line(line))
                added += 1
            except ValueError as e:
                msg = e.errors()[0]["msg"] if hasattr(e, "errors") else str(e)
                errors.append({"line": no, "text": line.strip()[:80], "error": msg.replace("Value error, ", "")})
        return {"added": added, "errors": errors}

    @router.get("/import-template")
    async def import_template():
        out = await asyncio.to_thread(build_template)
        return StreamingResponse(out, media_type=XLSX_MIME,
                                 headers={"Content-Disposition": "attachment; filename=cekilis_sablonu.xlsx"})

    @router.post("/import-excel")
    async def import_excel(file: UploadFile = File(...)):
        data = await file.read(IMPORT_MAX_BYTES + 1)
        if len(data) > IMPORT_MAX_BYTES:
            raise HTTPException(400, "Dosya en fazla 5 MB olabilir.")
        if not data:
            raise HTTPException(400, "Dosya boş.")
        try:
            rows = await asyncio.to_thread(read_import_rows, data)
        except ValueError as e:
            raise HTTPException(400, str(e))
        if not rows:
            raise HTTPException(400, "Dosyada çekiliş satırı bulunamadı.")
        added, errors = 0, []
        for no, line in rows:
            try:
                await insert(parse_line(line))
                added += 1
            except ValueError as e:
                msg = e.errors()[0]["msg"] if hasattr(e, "errors") else str(e)
                errors.append({"line": no, "text": line[:80], "error": msg.replace("Value error, ", "")})
        return {"added": added, "total": len(rows), "errors": errors}

    @router.get("")
    async def list_draws():
        return [{**d.model_dump(), "match": await match(d, False)} for d in await all_draws()]

    @router.get("/latest")
    async def latest_draw():
        """En son tarihli çekiliş (tarihsizler en sona; eşitlikte en son girilen). Hiç yoksa null."""
        draws = await all_draws()
        return draws[0].model_dump() if draws else None

    @router.get("/brief")
    async def brief_draws():
        """Bütün çekilişler, yalnızca tarih ve sayılar (en yeni önce); kuponun kendi çekilişi buradan seçilir."""
        return [d.model_dump(include={"id", "draw_date", "main_numbers", "bonus_number"}) for d in await all_draws()]

    @router.get("/{draw_id}/matches")
    async def draw_matches(draw_id: str):
        doc = await col.find_one({"id": draw_id}, {"_id": 0})
        if not doc:
            raise HTTPException(404, "Çekiliş bulunamadı")
        return await match(Draw(**doc), True)

    @router.put("/{draw_id}/prizes", response_model=Draw)
    async def set_prizes(draw_id: str, body: PrizesIn):
        doc = await col.find_one_and_update({"id": draw_id}, {"$set": {"prizes": body.prizes}},
                                            projection={"_id": 0}, return_document=True)
        if not doc:
            raise HTTPException(404, "Çekiliş bulunamadı")
        return doc

    @router.delete("/{draw_id}")
    async def delete_draw(draw_id: str):
        res = await col.delete_one({"id": draw_id})
        if not res.deleted_count:
            raise HTTPException(404, "Çekiliş bulunamadı")
        return {"deleted": True}

    def build_excel(rows: list, st: dict) -> io.BytesIO:
        wb = Workbook(write_only=True)
        ws = wb.create_sheet("Çekilişler")
        ws.append(["Tarih", "Sayı 1", "Sayı 2", "Sayı 3", "Sayı 4", "Sayı 5", "Artı", "Format", "Havuz ID",
                   "Havuz Artı Top", "Artı Tuttu", "5 Tutan", "4 Tutan", "3 Tutan", "2 Tutan"])
        for d, m in rows:
            tiers = {t["hits"]: t["count"] for t in m["tiers"]}
            ws.append([d.draw_date or "", *d.main_numbers, d.bonus_number,
                       f"{','.join(map(str, d.main_numbers))}+{d.bonus_number}", m["exact_id"] or "",
                       m.get("exact_combination", {}).get("bonus_number", ""),
                       ("Evet" if m["bonus_match"] else "Hayır") if m["exact_id"] else "",
                       *[tiers.get(k, "") for k in (5, 4, 3, 2)]])
        fs = wb.create_sheet("Sayı Frekansları")
        fs.append(["Ana Sayı", "Çıkma", "Yüzde", "Son Çıkıştan Beri (çekiliş)"])
        for r in st["main"]:
            fs.append([r["number"], r["count"], r["percent"], r["draws_since"]])
        fs.append([])
        fs.append(["Artı Top", "Çıkma"])
        for r in st["bonus"]:
            fs.append([r["number"], r["count"]])
        out = io.BytesIO()
        wb.save(out)
        out.seek(0)
        return out

    @router.get("/export-excel")
    async def export_excel():
        draws = await all_draws()
        if not draws:
            raise HTTPException(400, "Dışa aktarılacak çekiliş yok")
        rows = [(d, await match(d, False)) for d in draws]
        out = await asyncio.to_thread(build_excel, rows, await stats())
        return StreamingResponse(out, media_type=XLSX_MIME,
                                 headers={"Content-Disposition": f"attachment; filename=cekilisler_{len(draws)}.xlsx"})

    @router.get("/stats/summary")
    async def stats():
        draws = await all_draws()
        n = len(draws)
        main_freq, bonus_freq = [0] * 35, [0] * 15
        last_seen = {k: None for k in range(1, 35)}
        for i, d in enumerate(draws):  # newest first
            for x in d.main_numbers:
                main_freq[x] += 1
                if last_seen[x] is None:
                    last_seen[x] = i
            bonus_freq[d.bonus_number] += 1
        main = [{"number": k, "count": main_freq[k], "percent": round(100 * main_freq[k] / n, 1) if n else 0,
                 "draws_since": last_seen[k] if last_seen[k] is not None else n} for k in range(1, 35)]
        bonus = [{"number": k, "count": bonus_freq[k]} for k in range(1, 15)]
        by_count = sorted(main, key=lambda r: (-r["count"], r["number"]))
        sums = [sum(d.main_numbers) for d in draws]
        odds = [sum(x % 2 for x in d.main_numbers) for d in draws]
        exact = sum(1 for d in draws if state["keys"].size and np.any((state["keys"] & M34) == mask_of(d.main_numbers)))
        return {
            "total_draws": n,
            "main": main,
            "bonus": bonus,
            "most_frequent": by_count[:5],
            "least_frequent": sorted(main, key=lambda r: (r["count"], r["number"]))[:5],
            "most_overdue": sorted(main, key=lambda r: (-r["draws_since"], r["number"]))[:5],
            "bonus_most": sorted(bonus, key=lambda r: (-r["count"], r["number"]))[:3],
            "bonus_least": sorted(bonus, key=lambda r: (r["count"], r["number"]))[:3],
            "avg_sum": round(sum(sums) / n, 1) if n else None,
            "avg_odd": round(sum(odds) / n, 2) if n else None,
            "pool_exact_hits": exact,
        }

    return router
