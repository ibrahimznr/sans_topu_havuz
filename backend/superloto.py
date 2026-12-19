"""Süper Loto havuzu: 1–60 arasından 6 sayı, C(60,6) = 50.063.860 kolon.

Şans Topu ile aynı prensip: her altılı havuzda tam bir kez bulunur (ikiz yok), sıra rastgele karıştırılır ve
kolonun havuzdaki sırası (1'den başlayan) onun ID'sidir. Yeniden üretim sırayı ve dolayısıyla ID'leri değiştirir.

Bellekte her kolon için altılının kendisi değil, altılının sözlük-dışı (colex) sıra numarası (0..N-1) uint32 olarak
tutulur: 50 milyon x 4 bayt = 200 MB. Altılı ↔ sıra numarası dönüşümü kombinatoryal olarak hesaplanır.
Havuz MongoDB'de GridFS'e (kova `superloto`) tek dosya olarak yazılır; meta bilgi `superloto_meta`'dadır.
"""
import asyncio
import io
import logging
import random
from datetime import datetime, timezone
from math import comb
from typing import List, Optional

import numpy as np
from fastapi import APIRouter, HTTPException
from fastapi.responses import JSONResponse, StreamingResponse
from motor.motor_asyncio import AsyncIOMotorGridFSBucket
from openpyxl import Workbook
from openpyxl.cell import WriteOnlyCell
from openpyxl.styles import Alignment, Font, PatternFill
from pydantic import BaseModel, Field

logger = logging.getLogger(__name__)

MAX_NUMBER = 60
PICK = 6
TOTAL = comb(MAX_NUMBER, PICK)  # 50.063.860
EXCEL_MAX_ROWS = 100000
SAMPLE_MAX = 50
BULK_MAX = 50000  # toplu ID sorgusunda en fazla ID (Şans Topu ile aynı)

# BINOM[k][c] = C(c, k), c = 0..MAX_NUMBER-1 (colex sıralama tablosu)
BINOM = np.array([[comb(c, k) for c in range(MAX_NUMBER)] for k in range(PICK + 1)], dtype=np.int64)


def fmt_tr(n: int) -> str:
    return f"{n:,}".replace(",", ".")


def rank(nums) -> int:
    """Sıralı altılının (1–60) colex sıra numarası, 0..TOTAL-1."""
    return sum(comb(n - 1, i) for i, n in enumerate(sorted(nums), 1))


def unrank(r: int) -> List[int]:
    out = []
    for k in range(PICK, 0, -1):
        c = int(np.searchsorted(BINOM[k], r, side="right")) - 1
        out.append(c + 1)
        r -= comb(c, k)
    return out[::-1]


def unrank_many(ranks: np.ndarray) -> np.ndarray:
    """Vektörel unrank: (n,) sıra numarası → (n, 6) artan sıralı sayılar."""
    r = ranks.astype(np.int64)
    cols = np.empty((r.size, PICK), dtype=np.int64)
    for k in range(PICK, 0, -1):
        c = np.searchsorted(BINOM[k], r, side="right") - 1
        cols[:, k - 1] = c + 1
        r = r - BINOM[k][c]
    return cols


def item(idx: int, r: int) -> dict:
    nums = unrank(int(r))
    return {"index": idx, "numbers": nums, "formatted": ",".join(map(str, nums))}


class BulkLookupRequest(BaseModel):
    ids: List[int] = Field(..., min_length=1, max_length=BULK_MAX)


def bulk_lookup_items(pool: np.ndarray, ids: List[int]):
    """İstenen sırayla eşleşen kolonlar ve havuzda olmayan ID'ler (vektörel)."""
    valid = [i for i in ids if 1 <= i <= pool.size]
    missing = [i for i in ids if not 1 <= i <= pool.size]
    rows = unrank_many(pool[np.array(valid, dtype=np.int64) - 1]).tolist() if valid else []
    found = [{"index": i, "main_numbers": nums, "formatted": ",".join(map(str, nums))} for i, nums in zip(valid, rows)]
    return found, missing


def build_bulk_excel(found: list, missing: List[int]) -> io.BytesIO:
    wb = Workbook(write_only=True)
    ws = wb.create_sheet("Toplu Sorgu")
    ws.append(["Sorgu Sırası", "ID", "Sayı 1", "Sayı 2", "Sayı 3", "Sayı 4", "Sayı 5", "Sayı 6", "Format"])
    for n, f in enumerate(found, 1):
        ws.append([n, f["index"], *f["main_numbers"], f["formatted"]])
    if missing:
        ms = wb.create_sheet("Bulunamayanlar")
        ms.append(["ID"])
        for i in missing:
            ms.append([i])
    out = io.BytesIO()
    wb.save(out)
    out.seek(0)
    return out


def generate_pool(num: int, seed: Optional[int]) -> np.ndarray:
    # Tüm altılıların sıra numaraları tek kez, rastgele sırada (yerinde karıştırma: ek bellek yok)
    pool = np.arange(TOTAL, dtype=np.uint32)
    np.random.default_rng(seed).shuffle(pool)
    return pool[:num] if num < TOTAL else pool


class _Reader:
    """GridFS'e yüklerken diziyi baştan sona kopyalamadan parça parça okutur."""

    def __init__(self, arr: np.ndarray):
        self.mv, self.pos = memoryview(arr).cast("B"), 0

    def read(self, n: int = -1) -> bytes:
        end = len(self.mv) if n is None or n < 0 else min(self.pos + n, len(self.mv))
        out = bytes(self.mv[self.pos:end])
        self.pos = end
        return out


class GenerateRequest(BaseModel):
    num_combinations: int = TOTAL
    seed: Optional[int] = None


class FilterRequest(BaseModel):
    numbers: List[int]


def build_excel(pool: np.ndarray) -> io.BytesIO:
    rows = unrank_many(pool[:EXCEL_MAX_ROWS])
    wb = Workbook(write_only=True)
    ws = wb.create_sheet("Süper Loto")
    ws.freeze_panes = "A2"
    for col, w in zip("ABCDEFGH", [12, 9, 9, 9, 9, 9, 9, 22]):
        ws.column_dimensions[col].width = w
    fill = PatternFill(start_color="1F4E79", end_color="1F4E79", fill_type="solid")
    font = Font(name="Arial", size=11, bold=True, color="FFFFFF")
    header = []
    for h in ["Sıra", "Sayı 1", "Sayı 2", "Sayı 3", "Sayı 4", "Sayı 5", "Sayı 6", "Format"]:
        c = WriteOnlyCell(ws, value=h)
        c.fill, c.font, c.alignment = fill, font, Alignment(horizontal="center")
        header.append(c)
    ws.append(header)
    for i, nums in enumerate(rows.tolist(), 1):
        ws.append([i, *nums, ",".join(map(str, nums))])
    out = io.BytesIO()
    wb.save(out)
    out.seek(0)
    return out


def make_superloto_router(db):
    router = APIRouter(prefix="/api/superloto")
    bucket = AsyncIOMotorGridFSBucket(db, bucket_name="superloto")
    state = {"pool": np.zeros(0, dtype=np.uint32), "generated_at": None, "loading": False, "busy": None}
    lock = asyncio.Lock()

    def pool_or_error() -> np.ndarray:
        if state["loading"]:
            raise HTTPException(503, "Süper Loto havuzu yükleniyor, birkaç saniye sonra tekrar deneyin.")
        if state["busy"]:
            raise HTTPException(503, f"Süper Loto havuzu {state['busy']}, birkaç saniye sonra tekrar deneyin.")
        return state["pool"]

    async def load():
        meta = await db.superloto_meta.find_one({"_id": "meta"})
        if not meta:
            return
        state["loading"] = True
        try:
            stream = await bucket.open_download_stream(meta["file_id"])
            data = await stream.read()
            pool = np.frombuffer(data, dtype=np.uint32)
            if pool.size == meta["count"]:
                state["pool"], state["generated_at"] = pool, meta.get("generated_at")
                logger.info("Süper Loto: %d kolon MongoDB'den yüklendi", pool.size)
            else:
                logger.warning("Süper Loto havuzu eksik (%d / %d), yüklenmedi", pool.size, meta["count"])
        except Exception:  # bozuk / eksik dosya: havuz boş başlar, yeniden üretilebilir
            logger.exception("Süper Loto havuzu yüklenemedi")
        finally:
            state["loading"] = False

    async def persist(pool: np.ndarray, generated_at: str):
        old = [f["_id"] async for f in db["superloto.files"].find({}, {"_id": 1})]
        file_id = await bucket.upload_from_stream("havuz.u32", _Reader(pool), chunk_size_bytes=4 * 1024 * 1024)
        await db.superloto_meta.replace_one(
            {"_id": "meta"}, {"_id": "meta", "count": int(pool.size), "file_id": file_id, "generated_at": generated_at},
            upsert=True)
        for fid in old:  # yeni havuz yazıldıktan sonra eskisi silinir
            await bucket.delete(fid)

    @router.on_event("startup")
    async def _startup():
        asyncio.create_task(load())  # 200 MB okuma başlangıcı bekletmesin

    @router.get("/stats")
    async def stats():
        pool = state["pool"]
        return {"total_combinations": int(pool.size), "unique_six_combos": int(pool.size),  # yapı gereği ikiz yok
                "max_combinations": TOTAL, "generated_at": state["generated_at"], "loading": state["loading"], "busy": state["busy"],
                "storage": "mongodb"}

    @router.post("/generate")
    async def generate(req: GenerateRequest):
        if req.num_combinations <= 0:
            raise HTTPException(400, "Kombinasyon sayısı pozitif olmalıdır")
        if req.num_combinations > TOTAL:
            raise HTTPException(400, f"Maksimum {fmt_tr(TOTAL)} kombinasyon üretilebilir (her altılı yalnızca bir kez)")
        pool_or_error()
        async with lock:
            state["busy"] = "üretiliyor"  # bu sırada sorgular boş havuz yerine 503 alır
            try:
                state["pool"] = np.zeros(0, dtype=np.uint32)  # eski havuzu bırak: bellekte iki havuz birden durmasın
                pool = await asyncio.to_thread(generate_pool, req.num_combinations, req.seed)
                generated_at = datetime.now(timezone.utc).isoformat()
                await persist(pool, generated_at)
                state["pool"], state["generated_at"] = pool, generated_at
            except Exception:
                state["generated_at"] = None  # yarıda kaldı: havuz boş
                raise
            finally:
                state["busy"] = None
        return {"generated_count": int(pool.size), "total_count": int(pool.size),
                "message": f"{fmt_tr(pool.size)} benzersiz Süper Loto kombinasyonu oluşturuldu ve MongoDB'ye kaydedildi."}

    @router.post("/clear")
    async def clear():
        pool_or_error()
        async with lock:
            count = int(state["pool"].size)
            state["pool"], state["generated_at"] = np.zeros(0, dtype=np.uint32), None
            async for f in db["superloto.files"].find({}, {"_id": 1}):
                await bucket.delete(f["_id"])
            await db.superloto_meta.delete_many({})
        return {"cleared_count": count, "message": f"{fmt_tr(count)} Süper Loto kombinasyonu silindi."}

    @router.get("/combination/{index}")
    async def get_combination(index: int):
        pool = pool_or_error()
        if index < 1 or index > pool.size:
            raise HTTPException(404, f"{fmt_tr(index)}. kombinasyon bulunamadı! Lütfen 1-{fmt_tr(pool.size)} arasında bir sayı girin.")
        return item(index, pool[index - 1])

    @router.post("/filter")
    async def filter_combinations(req: FilterRequest):
        pool = pool_or_error()
        empty = {"found": False, "total_found": 0, "results": []}
        if not pool.size:
            return {**empty, "message": "Önbellek boş! Önce kombinasyon oluşturun."}
        nums = req.numbers
        if len(nums) != PICK:
            return {**empty, "message": "Tam olarak 6 sayı seçmelisiniz."}
        if any(n < 1 or n > MAX_NUMBER for n in nums):
            return {**empty, "message": "Sayılar 1-60 arasında olmalıdır."}
        if len(set(nums)) != PICK:
            return {**empty, "message": "Sayılar birbirinden farklı olmalıdır."}
        r = rank(nums)
        idxs = await asyncio.to_thread(lambda: np.flatnonzero(pool == r))
        results = [item(int(i) + 1, pool[i]) for i in idxs[:100]]
        total = int(idxs.size)
        msg = f"Kombinasyon bulundu: #{fmt_tr(results[0]['index'])}" if total else "Bu kombinasyon havuzda bulunamadı."
        return {"found": bool(total), "total_found": total, "results": results, "message": msg}

    @router.get("/sample")
    async def sample(count: int = 5):
        pool = pool_or_error()
        if not pool.size:
            return []
        picks = sorted(random.sample(range(pool.size), min(max(count, 1), pool.size, SAMPLE_MAX)))
        return [item(i + 1, pool[i]) for i in picks]

    @router.get("/export-excel")
    async def export_excel():
        pool = pool_or_error()
        if not pool.size:
            raise HTTPException(400, "Önce kombinasyon oluşturmanız gerekiyor!")
        out = await asyncio.to_thread(build_excel, pool)
        return StreamingResponse(out, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                                 headers={"Content-Disposition": "attachment; filename=super_loto_kombinasyonlari.xlsx"})

    def bulk_pool() -> np.ndarray:
        pool = pool_or_error()
        if not pool.size:
            raise HTTPException(400, "Süper Loto havuzu boş! Önce kombinasyon oluşturun.")
        return pool

    @router.post("/bulk-lookup")
    async def bulk_lookup(req: BulkLookupRequest):
        found, missing = await asyncio.to_thread(bulk_lookup_items, bulk_pool(), req.ids)
        freq = [0] * MAX_NUMBER
        for f in found:
            for n in f["main_numbers"]:
                freq[n - 1] += 1
        # Büyük listede FastAPI'nin genel dönüştürücüsü yavaş: içerik zaten düz JSON, doğrudan yazılır
        return JSONResponse({"total_requested": len(req.ids), "found_count": len(found), "not_found": missing,
                             "results": found, "main_freq": freq})

    @router.post("/bulk-lookup/export-excel")
    async def bulk_lookup_excel(req: BulkLookupRequest):
        found, missing = await asyncio.to_thread(bulk_lookup_items, bulk_pool(), req.ids)
        out = await asyncio.to_thread(build_bulk_excel, found, missing)
        return StreamingResponse(out, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                                 headers={"Content-Disposition": f"attachment; filename=super_loto_toplu_id_sorgu_{len(found)}.xlsx"})

    router.pool_state = state  # Süper Loto çekiliş eşleşmeleri aynı havuzu kullanır
    return router
