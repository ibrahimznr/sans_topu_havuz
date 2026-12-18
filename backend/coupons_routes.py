"""Taslak kuponlar: yalnızca sahibine görünür. Kuponda havuz ID'si tutulmaz, yalnızca kolonların sayıları."""
import asyncio
import re
import secrets
import unicodedata
import uuid
from datetime import datetime, timezone
from typing import Callable, List, Literal, Optional
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from pydantic import BaseModel, ConfigDict, Field, field_validator

from coupon_render import render, render_result

MAX_COLUMNS = 20
MAX_COUPONS = 200
EXPORT_TYPES = {"pdf": "application/pdf", "png": "image/png", "jpg": "image/jpeg"}
ExportFormat = Literal["pdf", "png", "jpg"]


def file_stem(name: str) -> str:
    ascii_name = unicodedata.normalize("NFKD", name.replace("ı", "i").replace("İ", "I")).encode("ascii", "ignore").decode()
    return re.sub(r"[^A-Za-z0-9]+", "_", ascii_name).strip("_")[:60] or "kupon"


async def export_response(name: str, columns: List[dict], fmt: str, draw_doc: Optional[dict] = None) -> Response:
    if draw_doc:
        data = await asyncio.to_thread(render_result, name, columns, draw_doc, fmt)
        stem = file_stem(name) + "_sonuc"
    else:
        data = await asyncio.to_thread(render, name, columns, fmt)
        stem = file_stem(name)
    disp = f"attachment; filename={stem}.{fmt}; filename*=UTF-8''{quote(stem)}.{fmt}"
    return Response(data, media_type=EXPORT_TYPES[fmt], headers={"Content-Disposition": disp})


class Column(BaseModel):
    # extra="forbid": istemci kolona ID vb. ek alan gönderirse reddedilir, veritabanına girmez.
    model_config = ConfigDict(extra="forbid")
    main_numbers: List[int] = Field(min_length=5, max_length=5)
    bonus_number: int = Field(ge=1, le=14)

    @field_validator("main_numbers")
    @classmethod
    def check_main(cls, v):
        if any(n < 1 or n > 34 for n in v):
            raise ValueError("Ana sayılar 1-34 arasında olmalıdır.")
        if len(set(v)) != 5:
            raise ValueError("Ana sayılar birbirinden farklı olmalıdır.")
        return sorted(v)


class CouponIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: Optional[str] = Field(default=None, max_length=80)
    columns: List[Column] = Field(min_length=1, max_length=MAX_COLUMNS)

    @field_validator("columns")
    @classmethod
    def dedupe(cls, cols):
        seen, out = set(), []
        for c in cols:
            k = (tuple(c.main_numbers), c.bonus_number)
            if k not in seen:
                seen.add(k)
                out.append(c)
        return out


class ResultExportIn(CouponIn):
    # Ekranda görülen çekilişle aynı sonucu üretmek için; verilmezse en son çekiliş kullanılır.
    draw_id: Optional[str] = Field(default=None, max_length=64)


def make_coupons_router(db, current_user: Callable) -> APIRouter:
    col = db.coupons
    router = APIRouter(prefix="/api/coupons")

    def public(d: dict) -> dict:
        out = {k: d[k] for k in ("id", "name", "status", "columns", "created_at", "updated_at")}
        out["share_token"] = d.get("share_token")
        return out

    def shared_view(d: dict) -> dict:
        # Bağlantıyı açan herkes görür: sahibi, kupon id'si, e-posta vb. yok; yalnızca ad ve kolon sayıları.
        return {"name": d["name"], "status": d["status"], "columns": d["columns"], "updated_at": d["updated_at"]}

    async def find_shared(token: str) -> dict:
        d = await col.find_one({"share_token": token}, {"_id": 0}) if 16 <= len(token) <= 64 else None
        if not d:
            raise HTTPException(404, "Paylaşılan kupon bulunamadı ya da paylaşım kaldırıldı.")
        return d

    async def find_draw(draw_id: Optional[str]) -> dict:
        proj = {"_id": 0, "draw_date": 1, "main_numbers": 1, "bonus_number": 1}
        draw_doc = await db.draws.find_one({"id": draw_id}, proj) if draw_id else None
        if not draw_doc:
            draw_doc = await db.draws.find_one({}, proj, sort=[("draw_date", -1), ("created_at", -1)])
        if not draw_doc:
            raise HTTPException(400, "Henüz çekiliş girilmedi.")
        return draw_doc

    # ---- Salt okunur paylaşım (giriş gerektirmez) ----
    @router.get("/shared/{token}")
    async def get_shared(token: str):
        return shared_view(await find_shared(token))

    @router.get("/shared/{token}/export")
    async def export_shared(token: str, format: ExportFormat = Query("pdf")):
        d = await find_shared(token)
        return await export_response(d["name"], d["columns"], format)

    @router.get("/shared/{token}/result-export")
    async def export_shared_result(token: str, format: ExportFormat = Query("pdf"),
                                   draw_id: Optional[str] = Query(None, max_length=64)):
        d = await find_shared(token)
        return await export_response(d["name"], d["columns"], format, await find_draw(draw_id))

    def default_name() -> str:
        return "Taslak " + datetime.now().strftime("%d.%m.%Y %H:%M")

    @router.get("")
    async def list_coupons(u: dict = Depends(current_user)):
        docs = await col.find({"user_id": u["id"]}, {"_id": 0}).sort("updated_at", -1).to_list(MAX_COUPONS)
        return [public(d) for d in docs]

    @router.post("")
    async def create_coupon(body: CouponIn, u: dict = Depends(current_user)):
        if await col.count_documents({"user_id": u["id"]}) >= MAX_COUPONS:
            raise HTTPException(400, f"En fazla {MAX_COUPONS} taslak kupon saklanabilir. Eskileri silin.")
        now = datetime.now(timezone.utc).isoformat()
        d = {"id": str(uuid.uuid4()), "user_id": u["id"], "name": (body.name or "").strip() or default_name(),
             "status": "taslak", "columns": [c.model_dump() for c in body.columns], "created_at": now, "updated_at": now}
        await col.insert_one(dict(d))
        return public(d)

    @router.post("/export")
    async def export_unsaved(body: CouponIn, format: ExportFormat = Query("pdf"), u: dict = Depends(current_user)):
        """Henüz kaydedilmemiş açık kuponu dışa aktarır; hiçbir şey saklanmaz."""
        return await export_response((body.name or "").strip() or default_name(),
                                     [c.model_dump() for c in body.columns], format)

    @router.post("/result-export")
    async def export_result(body: ResultExportIn, format: ExportFormat = Query("pdf"), u: dict = Depends(current_user)):
        """Açık kuponun son çekilişe göre sonucunu (isabetler renkli) dışa aktarır; hiçbir şey saklanmaz."""
        return await export_response((body.name or "").strip() or default_name(),
                                     [c.model_dump() for c in body.columns], format, await find_draw(body.draw_id))

    @router.post("/{coupon_id}/share")
    async def share_coupon(coupon_id: str, u: dict = Depends(current_user)):
        """Kayıtlı kupona salt okunur paylaşım bağlantısı (zaten varsa aynısı döner)."""
        d = await col.find_one({"id": coupon_id, "user_id": u["id"]}, {"_id": 0, "share_token": 1})
        if d is None:
            raise HTTPException(404, "Kupon bulunamadı.")
        token = d.get("share_token")
        if not token:
            token = secrets.token_urlsafe(24)
            await col.update_one({"id": coupon_id, "user_id": u["id"]},
                                 {"$set": {"share_token": token, "shared_at": datetime.now(timezone.utc).isoformat()}})
        return {"share_token": token}

    @router.delete("/{coupon_id}/share")
    async def unshare_coupon(coupon_id: str, u: dict = Depends(current_user)):
        """Paylaşımı kaldırır: eski bağlantı artık açılmaz."""
        res = await col.update_one({"id": coupon_id, "user_id": u["id"]}, {"$unset": {"share_token": "", "shared_at": ""}})
        if not res.matched_count:
            raise HTTPException(404, "Kupon bulunamadı.")
        return {"share_token": None}

    @router.get("/{coupon_id}/export")
    async def export_coupon(coupon_id: str, format: ExportFormat = Query("pdf"), u: dict = Depends(current_user)):
        d = await col.find_one({"id": coupon_id, "user_id": u["id"]}, {"_id": 0})
        if not d:
            raise HTTPException(404, "Kupon bulunamadı.")
        return await export_response(d["name"], d["columns"], format)

    @router.put("/{coupon_id}")
    async def update_coupon(coupon_id: str, body: CouponIn, u: dict = Depends(current_user)):
        upd = {"columns": [c.model_dump() for c in body.columns], "updated_at": datetime.now(timezone.utc).isoformat()}
        if (body.name or "").strip():
            upd["name"] = body.name.strip()
        res = await col.find_one_and_update({"id": coupon_id, "user_id": u["id"]}, {"$set": upd},
                                            projection={"_id": 0}, return_document=True)
        if not res:
            raise HTTPException(404, "Kupon bulunamadı.")
        return public(res)

    @router.delete("/{coupon_id}")
    async def delete_coupon(coupon_id: str, u: dict = Depends(current_user)):
        res = await col.delete_one({"id": coupon_id, "user_id": u["id"]})
        if not res.deleted_count:
            raise HTTPException(404, "Kupon bulunamadı.")
        return {"deleted": True}

    return router
