"""Taslak kuponlar: yalnızca sahibine görünür. Kuponda havuz ID'si tutulmaz, yalnızca kolonların sayıları."""
import uuid
from datetime import datetime, timezone
from typing import Callable, List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator

MAX_COLUMNS = 100
MAX_COUPONS = 200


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


def make_coupons_router(db, current_user: Callable) -> APIRouter:
    col = db.coupons
    router = APIRouter(prefix="/api/coupons")

    def public(d: dict) -> dict:
        return {k: d[k] for k in ("id", "name", "status", "columns", "created_at", "updated_at")}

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
