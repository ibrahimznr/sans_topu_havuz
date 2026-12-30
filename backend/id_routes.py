import asyncio
import io
import uuid
from datetime import datetime, timezone
from typing import Callable, List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from openpyxl import Workbook
from pydantic import BaseModel, Field

import id_generator as gen

MAX_N = 278256
MAX_VALUE = 10**9


class IdGenerateRequest(BaseModel):
    min_value: int = Field(ge=-MAX_VALUE, le=MAX_VALUE)
    max_value: int = Field(ge=-MAX_VALUE, le=MAX_VALUE)
    count: int = Field(ge=1, le=MAX_N)
    mean_type: Literal["none", "arithmetic", "geometric", "harmonic"] = "none"
    target_mean: Optional[float] = None
    distribution: Literal["stochastic", "homogeneous"] = "stochastic"
    seed: Optional[int] = None


class BatchSummary(BaseModel):
    id: str
    created_at: str
    params: dict
    stats: dict
    target_error: Optional[float] = None
    warning: Optional[str] = None


class BatchFull(BatchSummary):
    ids: List[int]


def validate(req: IdGenerateRequest):
    if req.min_value > req.max_value:
        raise HTTPException(400, "Min değeri Max değerinden büyük olamaz.")
    span = req.max_value - req.min_value + 1
    if req.count > span:
        raise HTTPException(400, f"[Min, Max] aralığında yalnızca {span} benzersiz tam sayı var; {req.count} adet üretilemez.")
    if req.mean_type == "none":
        return
    if req.target_mean is None:
        raise HTTPException(400, "Hedef ortalama değeri girilmelidir.")
    if not req.min_value <= req.target_mean <= req.max_value:
        raise HTTPException(400, "Hedef ortalama değeri [Min, Max] aralığının dışında olamaz.")
    if req.mean_type in ("geometric", "harmonic") and req.min_value < 1:
        raise HTTPException(400, "Geometrik ve harmonik ortalama için Min değeri en az 1 olmalıdır.")


def make_router(db, optional_user: Callable, guard) -> APIRouter:
    router = APIRouter(prefix="/api/id-generator")
    col = db.id_batches

    @router.post("/generate", response_model=BatchFull)
    async def generate_ids(req: IdGenerateRequest, u: Optional[dict] = Depends(optional_user)):
        await guard.check_ids(u)
        validate(req)
        try:
            ids = await asyncio.to_thread(
                gen.generate, req.min_value, req.max_value, req.count, req.mean_type,
                req.target_mean, req.distribution, req.seed)
        except gen.InfeasibleError as e:
            raise HTTPException(400, str(e))
        stats = gen.summarize(ids)
        error, warning = None, None
        if req.mean_type != "none":
            realized = stats[req.mean_type]
            error = realized - req.target_mean
            if abs(error) / max(1.0, abs(req.target_mean)) > 1e-6:
                warning = (f"Tam hedefe ulaşılamadı; tam sayı kısıtı nedeniyle ulaşılabilen en yakın değer "
                           f"{gen.tr(realized)} (sapma {gen.tr(error)}).")
        doc = BatchFull(id=str(uuid.uuid4()), created_at=datetime.now(timezone.utc).isoformat(),
                        params=req.model_dump(), stats=stats, target_error=error, warning=warning, ids=ids)
        await col.insert_one(doc.model_dump())
        return doc

    @router.get("/batches", response_model=List[BatchSummary])
    async def list_batches(limit: int = 10):
        docs = await col.find({}, {"_id": 0, "ids": 0}).sort("created_at", -1).to_list(min(max(limit, 1), 50))
        return [BatchSummary(**d) for d in docs]

    async def get_doc(batch_id: str) -> BatchFull:
        d = await col.find_one({"id": batch_id}, {"_id": 0})
        if not d:
            raise HTTPException(404, "Kayıt bulunamadı.")
        return BatchFull(**d)

    @router.get("/batches/{batch_id}", response_model=BatchFull)
    async def get_batch(batch_id: str):
        return await get_doc(batch_id)

    @router.delete("/batches/{batch_id}")
    async def delete_batch(batch_id: str):
        res = await col.delete_one({"id": batch_id})
        if not res.deleted_count:
            raise HTTPException(404, "Kayıt bulunamadı.")
        return {"deleted": True}

    def build_excel(b: BatchFull) -> io.BytesIO:
        wb = Workbook(write_only=True)
        ws = wb.create_sheet("ID Listesi")
        ws.append(["Sıra", "ID"])
        for i, v in enumerate(b.ids, 1):
            ws.append([i, v])
        info = wb.create_sheet("Özet")
        p, s = b.params, b.stats
        for row in [["Min", p["min_value"]], ["Max", p["max_value"]], ["Adet", p["count"]],
                    ["Hedef ortalama tipi", p["mean_type"]], ["Hedef ortalama", p["target_mean"]],
                    ["Dağılım", p["distribution"]], ["Aritmetik ortalama", s["arithmetic"]],
                    ["Geometrik ortalama", s["geometric"]], ["Harmonik ortalama", s["harmonic"]]]:
            info.append(row)
        out = io.BytesIO()
        wb.save(out)
        out.seek(0)
        return out

    @router.get("/batches/{batch_id}/export-excel")
    async def export_batch(batch_id: str):
        b = await get_doc(batch_id)
        out = await asyncio.to_thread(build_excel, b)
        return StreamingResponse(out, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                                 headers={"Content-Disposition": f"attachment; filename=id_listesi_{b.params['count']}.xlsx"})

    return router
