"""Süper Loto gerçek çekilişleri: giriş (tekli, metin, Excel), havuz eşleşmesi ve istatistik.

Çekiliş 1–60 arasından 6 farklı sayıdır (artı top yok). Mongo koleksiyonu: `superloto_draws`.
Havuz eşleşmesi: çekilen altılının Süper Loto havuzundaki ID'si ve 5 sayı tutan 324 kolonun ID'leri.
Havuz tam (50.063.860) olduğunda k sayı tutan kolon sayısı sabittir: C(6,k) * C(54, 6-k).
"""
import asyncio
import io
import re
import uuid
from collections import Counter
from datetime import datetime, timezone
from itertools import combinations
from math import comb
from typing import List, Optional

import numpy as np
from fastapi import APIRouter, File, HTTPException, UploadFile
from fastapi.responses import StreamingResponse
from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.worksheet.datavalidation import DataValidation
from pydantic import BaseModel, Field, field_validator

from draws_routes import DATE_RE, IMPORT_MAX_BYTES, IMPORT_MAX_ROWS, XLSX_MIME, _cell_text, _has_letters, _norm
from superloto import MAX_NUMBER, PICK, TOTAL, rank

TEMPLATE_HEADERS = ["Tarih", "Sayı 1", "Sayı 2", "Sayı 3", "Sayı 4", "Sayı 5", "Sayı 6"]
NEAR_MAX = 400  # 5 tutan kolon sayısı en fazla C(6,5)*54 = 324


class DrawIn(BaseModel):
    draw_date: Optional[str] = None
    main_numbers: List[int] = Field(min_length=PICK, max_length=PICK)

    @field_validator("main_numbers")
    @classmethod
    def check_numbers(cls, v):
        if any(n < 1 or n > MAX_NUMBER for n in v):
            raise ValueError("Sayılar 1-60 arasında olmalıdır.")
        if len(set(v)) != PICK:
            raise ValueError("Sayılar birbirinden farklı olmalıdır.")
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
    if len(nums) != PICK:
        raise ValueError("6 sayı gerekli")
    return DrawIn(draw_date=date, main_numbers=nums)


def header_map(row) -> Optional[dict]:
    cols = {}
    for i, v in enumerate(row):
        h = _norm(v)
        if h == "tarih":
            cols.setdefault("date", i)
        elif m := re.fullmatch(r"sayi ?([1-6])", h):
            cols.setdefault(f"n{m.group(1)}", i)
    return cols if all(f"n{k}" in cols for k in range(1, PICK + 1)) else None


def row_to_line(row, cols: Optional[dict]) -> str:
    keys = [f"n{k}" for k in range(1, PICK + 1)]
    if cols:
        cells = [row[cols["date"]] if "date" in cols and cols["date"] < len(row) else None]
        cells += [row[cols[k]] if cols[k] < len(row) else None for k in keys]
    else:
        cells = list(row)
    return " ".join(t for t in (_cell_text(v) for v in cells) if t)


def read_import_rows(data: bytes) -> List[tuple]:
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


def build_template() -> io.BytesIO:
    wb = Workbook()
    ws = wb.active
    ws.title = "Çekilişler"
    ws.append(TEMPLATE_HEADERS)
    for c in ws[1]:
        c.font, c.fill, c.alignment = Font(bold=True, color="FFFFFF"), PatternFill("solid", fgColor="0E7490"), Alignment(horizontal="center")
    ws.freeze_panes = "A2"
    ws.column_dimensions["A"].width = 14
    for col in "BCDEFG":
        ws.column_dimensions[col].width = 10
    ws.column_dimensions["A"].number_format = "DD.MM.YYYY"
    dv = DataValidation(type="whole", operator="between", formula1="1", formula2="60", allow_blank=True,
                        showErrorMessage=True, errorTitle="Geçersiz sayı", error="Sayılar 1-60 arasında olmalıdır.")
    ws.add_data_validation(dv)
    dv.add("B2:G1001")

    info = wb.create_sheet("Açıklama")
    info.column_dimensions["A"].width = 95
    for text, bold in [
        ("Süper Loto çekiliş Excel şablonu", True),
        ("", False),
        ("• Çekilişleri 'Çekilişler' sayfasına, başlık satırının altına satır satır yazın (her satır bir çekiliş).", False),
        ("• Tarih: GG.AA.YYYY ya da Excel tarih hücresi. İsteğe bağlıdır, boş bırakılabilir.", False),
        ("• Sayı 1 – Sayı 6: 1–60 arasında, birbirinden farklı 6 sayı (sıra önemli değil). Artı top yoktur.", False),
        ("• Aynı tarih ve sayılarla zaten kayıtlı çekiliş tekrar eklenmez; hatalı satırlar yükleme sonunda listelenir.", False),
        ("• Uygulamanın 'Excel'e Aktar' ile verdiği dosya da aynı başlıkları kullandığı için tekrar yüklenebilir.", False),
        ("", False),
        ("Örnek satırlar (bu sayfadaki örnekler içe aktarılmaz):", True),
    ]:
        info.append([text])
        info.cell(info.max_row, 1).font = Font(bold=bold)
    ex = info.max_row + 1
    for j, h in enumerate(TEMPLATE_HEADERS, 1):
        info.cell(ex, j, h).font = Font(bold=True)
    for k, row in enumerate([["04.06.2026", 3, 17, 25, 38, 44, 59], ["01.06.2026", 8, 12, 19, 33, 47, 52]], 1):
        for j, v in enumerate(row, 1):
            info.cell(ex + k, j, v)
    wb.active = 0
    out = io.BytesIO()
    wb.save(out)
    out.seek(0)
    return out


def full_pool_tiers() -> list:
    return [{"hits": k, "count": comb(PICK, k) * comb(MAX_NUMBER - PICK, PICK - k)} for k in (5, 4, 3)]


def five_hit_combos(nums: List[int]) -> List[List[int]]:
    """Çekilişle tam 5 sayı ortak olan tüm altılılar: 6 x 54 = 324."""
    others = [n for n in range(1, MAX_NUMBER + 1) if n not in nums]
    return [sorted([*keep, x]) for keep in combinations(nums, PICK - 1) for x in others]


def make_superloto_draws_router(db, state: dict) -> APIRouter:
    router = APIRouter(prefix="/api/superloto/draws")
    col = db.superloto_draws

    def pool() -> np.ndarray:
        # Havuz yüklenirken/üretilirken eşleşme yapılmaz (boş havuz gibi davranılır)
        return state["pool"] if not state["loading"] and not state["busy"] else np.zeros(0, dtype=np.uint32)

    cache = {"key": None, "ids": {}}  # havuz değişene kadar: sıra numarası → ID (havuzda yoksa None)

    def lookup(p: np.ndarray, ranks: List[int]) -> dict:
        if len(ranks) <= 8:  # az sayıda: her biri için doğrudan karşılaştırma (~50 ms)
            out = {}
            for r in ranks:
                pos = np.flatnonzero(p == r)
                out[r] = int(pos[0]) + 1 if pos.size else None
            return out
        # çok sayıda: 50 MB'lık işaret tablosu, havuz parça parça taranır (~1,5 sn, ek bellek az)
        table = np.zeros(TOTAL, dtype=bool)
        table[np.array(ranks, dtype=np.int64)] = True
        out = dict.fromkeys(ranks)
        chunk = 1 << 22
        for start in range(0, p.size, chunk):
            part = p[start:start + chunk]
            for i in np.flatnonzero(table[part]):
                out[int(part[i])] = start + int(i) + 1
        return out

    def ids_of(ranks: List[int]) -> dict:
        """sıra numarası → havuz ID'si (havuzda olmayanlar dönmez)."""
        p = pool()
        if not p.size or not ranks:
            return {}
        key = (state["generated_at"], int(p.size))
        if cache["key"] != key:
            cache["key"], cache["ids"] = key, {}
        missing = sorted({r for r in ranks if r not in cache["ids"]})
        if missing:
            cache["ids"].update(lookup(p, missing))
        return {r: cache["ids"][r] for r in set(ranks) if cache["ids"][r] is not None}

    async def insert(d: DrawIn) -> Draw:
        if await col.find_one({"draw_date": d.draw_date, "main_numbers": d.main_numbers}):
            raise ValueError("Bu çekiliş zaten kayıtlı")
        draw = Draw(**d.model_dump(), id=str(uuid.uuid4()), created_at=datetime.now(timezone.utc).isoformat())
        await col.insert_one(draw.model_dump())
        return draw

    async def all_draws() -> List[Draw]:
        docs = await col.find({}, {"_id": 0}).to_list(None)
        return sorted((Draw(**d) for d in docs), key=lambda d: (d.draw_date or "", d.created_at), reverse=True)

    def base_match(exact_id: Optional[int]) -> dict:
        size = int(pool().size)
        return {"pool_size": size, "exact_id": exact_id, "tiers": full_pool_tiers() if size == TOTAL else [],
                "five_matches": []}

    async def matches_for(draws: List[Draw]) -> List[dict]:
        found = await asyncio.to_thread(ids_of, [rank(d.main_numbers) for d in draws])
        return [base_match(found.get(rank(d.main_numbers))) for d in draws]

    async def insert_lines(lines) -> dict:
        added, errors = 0, []
        for no, line in lines:
            try:
                await insert(parse_line(line))
                added += 1
            except ValueError as e:
                msg = e.errors()[0]["msg"] if hasattr(e, "errors") else str(e)
                errors.append({"line": no, "text": line.strip()[:80], "error": msg.replace("Value error, ", "")})
        return {"added": added, "errors": errors}

    @router.post("", response_model=Draw)
    async def add_draw(d: DrawIn):
        try:
            return await insert(d)
        except ValueError as e:
            raise HTTPException(400, str(e))

    @router.post("/bulk")
    async def add_bulk(body: BulkIn):
        return await insert_lines((no, line) for no, line in enumerate(body.text.splitlines(), 1) if line.strip())

    @router.get("/import-template")
    async def import_template():
        out = await asyncio.to_thread(build_template)
        return StreamingResponse(out, media_type=XLSX_MIME,
                                 headers={"Content-Disposition": "attachment; filename=super_loto_cekilis_sablonu.xlsx"})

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
        return {**await insert_lines(rows), "total": len(rows)}

    @router.get("")
    async def list_draws():
        draws = await all_draws()
        return [{**d.model_dump(), "match": m} for d, m in zip(draws, await matches_for(draws))]

    @router.get("/latest")
    async def latest_draw():
        draws = await all_draws()
        return draws[0].model_dump() if draws else None

    @router.get("/brief")
    async def brief_draws():
        """Bütün çekilişler, yalnızca tarih ve sayılar (en yeni önce); kuponun kendi çekilişi buradan seçilir."""
        return [d.model_dump(include={"id", "draw_date", "main_numbers"}) for d in await all_draws()]

    @router.get("/{draw_id}/matches")
    async def draw_matches(draw_id: str):
        doc = await col.find_one({"id": draw_id}, {"_id": 0})
        if not doc:
            raise HTTPException(404, "Çekiliş bulunamadı")
        d = Draw(**doc)
        near = five_hit_combos(d.main_numbers)
        found = await asyncio.to_thread(ids_of, [rank(d.main_numbers), *(rank(c) for c in near)])
        out = base_match(found.get(rank(d.main_numbers)))
        rows = [{"id": found[rank(c)], "main_numbers": c} for c in near if rank(c) in found]
        out["five_matches"] = sorted(rows, key=lambda r: r["id"])[:NEAR_MAX]
        return out

    @router.delete("/{draw_id}")
    async def delete_draw(draw_id: str):
        res = await col.delete_one({"id": draw_id})
        if not res.deleted_count:
            raise HTTPException(404, "Çekiliş bulunamadı")
        return {"deleted": True}

    @router.get("/stats/summary")
    async def stats():
        draws = await all_draws()
        n = len(draws)
        freq = [0] * (MAX_NUMBER + 1)
        last_seen = {k: None for k in range(1, MAX_NUMBER + 1)}
        pairs = Counter()
        for i, d in enumerate(draws):  # en yeni önce
            for x in d.main_numbers:
                freq[x] += 1
                if last_seen[x] is None:
                    last_seen[x] = i
            pairs.update(combinations(d.main_numbers, 2))
        main = [{"number": k, "count": freq[k], "percent": round(100 * freq[k] / n, 1) if n else 0,
                 "draws_since": last_seen[k] if last_seen[k] is not None else n} for k in range(1, MAX_NUMBER + 1)]
        sums = [sum(d.main_numbers) for d in draws]
        odds = [sum(x % 2 for x in d.main_numbers) for d in draws]
        consecutive = sum(1 for d in draws if any(b - a == 1 for a, b in zip(d.main_numbers, d.main_numbers[1:])))
        found = await asyncio.to_thread(ids_of, [rank(d.main_numbers) for d in draws])
        top_pairs = sorted(pairs.items(), key=lambda kv: (-kv[1], kv[0]))[:5]
        return {
            "total_draws": n,
            "main": main,
            "most_frequent": sorted(main, key=lambda r: (-r["count"], r["number"]))[:5],
            "least_frequent": sorted(main, key=lambda r: (r["count"], r["number"]))[:5],
            "most_overdue": sorted(main, key=lambda r: (-r["draws_since"], r["number"]))[:5],
            "top_pairs": [{"numbers": list(p), "count": c} for p, c in top_pairs if c > 1],
            "avg_sum": round(sum(sums) / n, 1) if n else None,
            "avg_odd": round(sum(odds) / n, 2) if n else None,
            "consecutive_draws": consecutive,
            "pool_exact_hits": sum(1 for d in draws if rank(d.main_numbers) in found),
        }

    def build_excel(rows: list, st: dict) -> io.BytesIO:
        wb = Workbook(write_only=True)
        ws = wb.create_sheet("Çekilişler")
        ws.append([*TEMPLATE_HEADERS, "Format", "Havuz ID"])
        for d, m in rows:
            ws.append([d.draw_date or "", *d.main_numbers, ",".join(map(str, d.main_numbers)), m["exact_id"] or ""])
        fs = wb.create_sheet("Sayı Frekansları")
        fs.append(["Sayı", "Çıkma", "Yüzde", "Son Çıkıştan Beri (çekiliş)"])
        for r in st["main"]:
            fs.append([r["number"], r["count"], r["percent"], r["draws_since"]])
        out = io.BytesIO()
        wb.save(out)
        out.seek(0)
        return out

    @router.get("/export-excel")
    async def export_excel():
        draws = await all_draws()
        if not draws:
            raise HTTPException(400, "Dışa aktarılacak çekiliş yok")
        rows = list(zip(draws, await matches_for(draws)))
        out = await asyncio.to_thread(build_excel, rows, await stats())
        return StreamingResponse(out, media_type=XLSX_MIME,
                                 headers={"Content-Disposition": f"attachment; filename=super_loto_cekilisler_{len(draws)}.xlsx"})

    return router
