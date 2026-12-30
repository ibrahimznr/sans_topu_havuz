from fastapi import FastAPI, APIRouter, HTTPException
from fastapi.responses import JSONResponse, StreamingResponse
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field
from typing import List, Optional
from datetime import datetime, timezone
from pathlib import Path
from openpyxl import Workbook
from openpyxl.cell import WriteOnlyCell
from openpyxl.styles import Font, PatternFill, Alignment
import numpy as np
from itertools import combinations
from id_routes import make_router
from draws_routes import make_draws_router
from backtest_routes import make_backtest_router
from auth_routes import make_auth, secret_key
from coupons_routes import make_coupons_router
from iddaa_routes import make_iddaa_router
from play_guard import PlayGuard, make_optional
from scan_queue import ScanQueue
from plays_routes import ensure_play_indexes, make_plays_router
from admin_routes import make_admin_router
from site_routes import ensure_site_indexes, make_site_router
from superloto import make_superloto_router
from superloto_draws import make_superloto_draws_router
import random
import asyncio
import io
import os
import logging

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

client = AsyncIOMotorClient(os.environ['MONGO_URL'])
db = client[os.environ['DB_NAME']]

app = FastAPI()
api = APIRouter(prefix="/api/kombinasyonlar")
logger = logging.getLogger(__name__)
logging.basicConfig(level=logging.INFO)

DEFAULT_COMBINATION_COUNT = 278256
MAX_UNIQUE_FIVES = 278256
MAX_TOTAL = MAX_UNIQUE_FIVES
CHUNK = 20000
EXCEL_MAX_ROWS = 100000
BULK_MAX = 50000

# In-memory index: key = 34-bit mask of main numbers | (bonus << 34)
STATE = {"keys": np.zeros(0, dtype=np.int64), "generated_at": None}
LOCK = asyncio.Lock()


class GenerateRequest(BaseModel):
    num_combinations: int = DEFAULT_COMBINATION_COUNT
    seed: Optional[int] = None


class FilterRequest(BaseModel):
    main_numbers: List[int]
    bonus_number: Optional[int] = None


class CombinationItem(BaseModel):
    index: int
    main_numbers: List[int]
    bonus_number: int
    formatted: str


class FilterResult(BaseModel):
    found: bool
    total_found: int
    results: List[CombinationItem]
    message: str


def mask_of(nums):
    m = 0
    for n in nums:
        m |= 1 << (n - 1)
    return m


def decode(key: int):
    key = int(key)
    mask = key & ((1 << 34) - 1)
    main = [i + 1 for i in range(34) if mask >> i & 1]
    return main, key >> 34


def item(idx: int, key: int) -> dict:
    main, bonus = decode(key)
    return {"index": idx, "main_numbers": main, "bonus_number": bonus,
            "formatted": f"{','.join(map(str, main))}+{bonus}"}


def generate_keys(num: int, seed: Optional[int]) -> np.ndarray:
    # every 5-number set appears exactly once (no twins), bonus is random
    rng = np.random.default_rng(seed)
    masks = np.array([mask_of(c) for c in combinations(range(1, 35), 5)], dtype=np.int64)
    rng.shuffle(masks)
    bonus = rng.integers(1, 15, size=masks.size, dtype=np.int64)
    return (masks | (bonus << 34))[:num]


async def persist(keys: np.ndarray, generated_at: str):
    await db.kombinasyon_chunks.delete_many({})
    docs = [{"_id": i, "keys": keys[s:s + CHUNK].tolist()} for i, s in enumerate(range(0, len(keys), CHUNK))]
    if docs:
        await db.kombinasyon_chunks.insert_many(docs)
    await db.kombinasyon_meta.replace_one(
        {"_id": "meta"}, {"_id": "meta", "count": int(len(keys)), "generated_at": generated_at}, upsert=True)


@app.on_event("startup")
async def load_from_db():
    secret_key()  # SECRET_KEY yoksa açık bir hatayla dur
    await db.users.create_index("email", unique=True)
    await db.coupons.create_index([("user_id", 1), ("updated_at", -1)])
    await db.coupons.create_index("share_token", unique=True, partialFilterExpression={"share_token": {"$type": "string"}})
    await ensure_site_indexes(db)
    await ensure_play_indexes(db)
    meta = await db.kombinasyon_meta.find_one({"_id": "meta"})
    if not meta:
        return
    chunks = await db.kombinasyon_chunks.find({}).sort("_id", 1).to_list(None)
    keys = [k for c in chunks for k in c["keys"]]
    if len(keys) == meta["count"]:
        STATE["keys"] = np.array(keys, dtype=np.int64)
        STATE["generated_at"] = meta.get("generated_at")
        logger.info("Loaded %d combinations from MongoDB", len(keys))


@api.get("/stats")
async def get_stats():
    keys = STATE["keys"]
    fives = int(np.unique(keys & ((1 << 34) - 1)).size) if keys.size else 0
    return {"total_combinations": int(keys.size), "unique_five_combos": fives,
            "default_target": DEFAULT_COMBINATION_COUNT, "generated_at": STATE["generated_at"],
            "storage": "mongodb"}


@api.post("/generate")
async def generate(req: GenerateRequest):
    if req.num_combinations <= 0:
        raise HTTPException(400, "Kombinasyon sayısı pozitif olmalıdır")
    if req.num_combinations > MAX_TOTAL:
        raise HTTPException(400, "Maksimum 278.256 kombinasyon üretilebilir (her beşli yalnızca bir kez)")
    async with LOCK:
        keys = await asyncio.to_thread(generate_keys, req.num_combinations, req.seed)
        generated_at = datetime.now(timezone.utc).isoformat()
        await persist(keys, generated_at)
        STATE["keys"], STATE["generated_at"] = keys, generated_at
    n = f"{len(keys):,}".replace(",", ".")
    return {"generated_count": int(len(keys)), "total_count": int(len(keys)),
            "message": f"{n} benzersiz kombinasyon oluşturuldu ve MongoDB'ye kaydedildi."}


@api.post("/clear")
async def clear():
    async with LOCK:
        count = int(STATE["keys"].size)
        STATE["keys"], STATE["generated_at"] = np.zeros(0, dtype=np.int64), None
        await db.kombinasyon_chunks.delete_many({})
        await db.kombinasyon_meta.delete_many({})
    n = f"{count:,}".replace(",", ".")
    return {"cleared_count": count, "message": f"{n} kombinasyon silindi. Önbellek temizlendi."}


@api.get("/combination/{index}", response_model=CombinationItem)
async def get_combination(index: int):
    keys = STATE["keys"]
    if index < 1 or index > keys.size:
        raise HTTPException(404, f"{index}. kombinasyon bulunamadı! Lütfen 1-{keys.size} arasında bir sayı girin.")
    return item(index, keys[index - 1])


@api.post("/filter", response_model=FilterResult)
async def filter_combinations(req: FilterRequest):
    keys = STATE["keys"]
    empty = {"found": False, "total_found": 0, "results": []}
    if not keys.size:
        return {**empty, "message": "Önbellek boş! Önce kombinasyon oluşturun."}
    main = req.main_numbers
    if len(main) != 5:
        return {**empty, "message": "Tam olarak 5 ana sayı seçmelisiniz."}
    if any(n < 1 or n > 34 for n in main):
        return {**empty, "message": "Ana sayılar 1-34 arasında olmalıdır."}
    if len(set(main)) != 5:
        return {**empty, "message": "Ana sayılar birbirinden farklı olmalıdır."}
    bonus = req.bonus_number
    if bonus is not None and not 1 <= bonus <= 14:
        return {**empty, "message": "Bonus sayı 1-14 arasında olmalıdır."}

    m = mask_of(main)
    if bonus is None:
        idxs = np.nonzero((keys & ((1 << 34) - 1)) == m)[0]
    else:
        idxs = np.nonzero(keys == (m | (bonus << 34)))[0]
    results = [item(int(i) + 1, keys[i]) for i in idxs[:100]]
    total = int(idxs.size)
    if total:
        msg = (f"Seçilen 5 ana sayı ile {total} kombinasyon bulundu (tüm bonus değerleri)"
               if bonus is None else f"Kombinasyon {total} kez bulundu!")
    else:
        msg = "Bu ana sayılarla kombinasyon bulunamadı." if bonus is None else "Bu kombinasyon bulunamadı."
    return {"found": bool(total), "total_found": total, "results": results, "message": msg}


@api.get("/sample", response_model=List[CombinationItem])
async def sample(count: int = 5):
    keys = STATE["keys"]
    if not keys.size:
        return []
    picks = sorted(random.sample(range(keys.size), min(max(count, 1), keys.size, 50)))
    return [item(i + 1, keys[i]) for i in picks]


def build_excel(keys: np.ndarray) -> io.BytesIO:
    wb = Workbook(write_only=True)
    ws = wb.create_sheet("Kombinasyonlar")
    ws.freeze_panes = "A2"
    for col, w in zip("ABCDEFGH", [12, 9, 9, 9, 9, 9, 9, 20]):
        ws.column_dimensions[col].width = w
    fill = PatternFill(start_color="1F4E79", end_color="1F4E79", fill_type="solid")
    font = Font(name="Arial", size=11, bold=True, color="FFFFFF")
    header = []
    for h in ["Sıra", "Sayı 1", "Sayı 2", "Sayı 3", "Sayı 4", "Sayı 5", "Bonus", "Format"]:
        c = WriteOnlyCell(ws, value=h)
        c.fill, c.font, c.alignment = fill, font, Alignment(horizontal="center")
        header.append(c)
    ws.append(header)
    for i, k in enumerate(keys[:EXCEL_MAX_ROWS].tolist(), 1):
        main, bonus = decode(k)
        ws.append([i, *main, bonus, f"{','.join(map(str, main))}+{bonus}"])
    out = io.BytesIO()
    wb.save(out)
    out.seek(0)
    return out


@api.get("/export-excel")
async def export_excel():
    keys = STATE["keys"]
    if not keys.size:
        raise HTTPException(400, "Önce kombinasyon oluşturmanız gerekiyor!")
    out = await asyncio.to_thread(build_excel, keys)
    filename = f"sans_topu_kombinasyonlari_{keys.size}.xlsx"
    return StreamingResponse(out, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                             headers={"Content-Disposition": f"attachment; filename={filename}"})


class BulkLookupRequest(BaseModel):
    ids: List[int] = Field(..., min_length=1, max_length=BULK_MAX)


def bulk_lookup_items(ids: List[int]):
    keys = STATE["keys"]
    found, missing = [], []
    for i in ids:
        (found.append(item(i, keys[i - 1])) if 1 <= i <= keys.size else missing.append(i))
    return found, missing


@api.post("/bulk-lookup")
async def bulk_lookup(req: BulkLookupRequest):
    if not STATE["keys"].size:
        raise HTTPException(400, "Önbellek boş! Önce kombinasyon oluşturun.")
    found, missing = bulk_lookup_items(req.ids)
    freq = [0] * 34
    bonus = [0] * 14
    for f in found:
        for n in f["main_numbers"]:
            freq[n - 1] += 1
        bonus[f["bonus_number"] - 1] += 1
    # Büyük listede FastAPI'nin genel dönüştürücüsü yavaş: içerik zaten düz JSON, doğrudan yazılır
    return JSONResponse({"total_requested": len(req.ids), "found_count": len(found), "not_found": missing,
                         "results": found, "main_freq": freq, "bonus_freq": bonus})


def build_bulk_excel(found: list, missing: List[int]) -> io.BytesIO:
    wb = Workbook(write_only=True)
    ws = wb.create_sheet("Toplu Sorgu")
    ws.append(["Sorgu Sırası", "ID", "Sayı 1", "Sayı 2", "Sayı 3", "Sayı 4", "Sayı 5", "Artı", "Format"])
    for n, f in enumerate(found, 1):
        ws.append([n, f["index"], *f["main_numbers"], f["bonus_number"], f["formatted"]])
    if missing:
        ms = wb.create_sheet("Bulunamayanlar")
        ms.append(["ID"])
        for i in missing:
            ms.append([i])
    out = io.BytesIO()
    wb.save(out)
    out.seek(0)
    return out


@api.post("/bulk-lookup/export-excel")
async def bulk_lookup_excel(req: BulkLookupRequest):
    if not STATE["keys"].size:
        raise HTTPException(400, "Önbellek boş! Önce kombinasyon oluşturun.")
    found, missing = bulk_lookup_items(req.ids)
    out = await asyncio.to_thread(build_bulk_excel, found, missing)
    return StreamingResponse(out, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                             headers={"Content-Disposition": f"attachment; filename=toplu_id_sorgu_{len(found)}.xlsx"})


app.include_router(api)
auth_router, current_user = make_auth(db)
guard, optional_user = PlayGuard(db), make_optional(current_user)  # aylık limit ve mola kuralları
scanner = ScanQueue()  # kupon taramaları tek sırada
app.include_router(make_router(db, optional_user, guard))
app.include_router(make_draws_router(db, STATE, mask_of, decode))
app.include_router(make_backtest_router(db))
app.include_router(auth_router)
app.include_router(make_coupons_router(db, current_user, STATE, decode, optional_user, guard, scanner))
app.include_router(make_iddaa_router(db, current_user, guard))
app.include_router(make_plays_router(db, current_user, guard, scanner))
app.include_router(make_site_router(db, current_user))
app.include_router(make_admin_router(db, current_user))
superloto_router = make_superloto_router(db)
app.include_router(superloto_router)
app.include_router(make_superloto_draws_router(db, superloto_router.pool_state))

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
