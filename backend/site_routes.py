"""Sitenin girişsiz okuduğu içerik (/api/site) ve kimliksiz ziyaretçi hareketleri.

Ziyaretçi kaydında IP, e-posta, hesap ya da tarayıcı dökümü tutulmaz: yalnızca sekme ömürlü rastgele bir anahtar,
açılan sayfalar ve cihaz türü. Kayıtlar 30 gün sonra kendiliğinden silinir (TTL dizini).
"""
import re
import time
from collections import OrderedDict
from typing import Callable, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import Response
from pydantic import BaseModel, ConfigDict, Field

from site_common import CONTENT, ID_RE, LEGAL_KINDS, current_legal, get_settings, jsonable, live_filter, now

VISIT_DAYS = 30
EVENTS_KEPT = 40
IP_PER_MINUTE = 120
MAX_IPS = 5000
COUNTERS = {"banner_click": ("banners", "clicks"), "story_open": ("stories", "views"),
            "story_click": ("stories", "clicks"), "campaign_open": ("campaigns", "clicks")}


class TrackIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    sid: str = Field(pattern=r"^[0-9a-f]{32}$")
    kind: Literal["view", "ping", "leave", "banner_click", "story_open", "story_click", "campaign_open"]
    page: str = Field(pattern=r"^[a-z0-9]{1,30}$")
    ref: Optional[str] = Field(default=None, pattern=r"^[0-9a-f]{32}$")
    member: bool = False


def device_of(ua: str) -> str:
    if re.search(r"iPad|Tablet|Android(?!.*Mobile)", ua):
        return "tablet"
    return "mobile" if re.search(r"Mobi|iPhone|Android", ua) else "desktop"


def make_site_router(db, current_user: Callable) -> APIRouter:
    router = APIRouter(prefix="/api/site")
    hits: OrderedDict = OrderedDict()  # IP yalnızca bellekte, dakikalık sınır için

    def limited(ip: str) -> bool:
        minute = int(time.time() // 60)
        m, n = hits.get(ip, (minute, 0))
        n = n + 1 if m == minute else 1
        hits[ip] = (minute, n)
        hits.move_to_end(ip)
        if len(hits) > MAX_IPS:
            hits.popitem(last=False)
        return n > IP_PER_MINUTE

    @router.get("/home")
    async def home():
        live = live_filter()
        hide = {"_id": 0, "clicks": 0, "views": 0, "active": 0, "created_at": 0, "updated_at": 0}
        out = {}
        for key, coll in CONTENT.items():
            order = [("ends_at", 1)] if key == "campaigns" else [("order", 1), ("created_at", -1)]
            out[key] = [jsonable(d) for d in await db[coll].find(live, hide).sort(order).to_list(50)]
        legal = []
        for kind in LEGAL_KINDS:
            d = await current_legal(db, kind)
            if d:
                legal.append({"kind": kind, "title": d["title"], "version": d["version"]})
        return {**out, "legal": legal, "settings": await get_settings(db)}

    @router.get("/legal/{kind}")
    async def legal(kind: str):
        d = await current_legal(db, kind) if kind in LEGAL_KINDS else None
        if not d:
            raise HTTPException(404, "Metin henüz yayınlanmadı.")
        return {k: v for k, v in jsonable(d).items() if k in ("kind", "title", "body", "version", "published_at")}

    @router.get("/media/{media_id}")
    async def media(media_id: str):
        d = await db.site_media.find_one({"_id": media_id}) if ID_RE.match(media_id) else None
        if not d:
            raise HTTPException(404, "Görsel bulunamadı.")
        return Response(bytes(d["data"]), media_type="image/webp", headers={
            "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff"})

    @router.post("/track", status_code=204)
    async def track(body: TrackIn, request: Request):
        if limited(request.client.host if request.client else "-") or not (await get_settings(db))["visitor_tracking"]:
            return Response(status_code=204)
        t = now()
        if body.kind == "ping":
            # Yalnızca var olan ziyareti canlı tutar
            await db.visitor_sessions.update_one({"_id": body.sid}, {"$set": {"last_at": t, "member": body.member, "left": False}})
            return Response(status_code=204)
        if body.kind == "leave":
            await db.visitor_sessions.update_one({"_id": body.sid}, {"$set": {"left": True}})
            return Response(status_code=204)
        event = {"at": t, "kind": body.kind, "page": body.page}
        if body.kind != "view":
            key, counter = COUNTERS[body.kind]
            d = await db[CONTENT[key]].find_one_and_update({"id": body.ref or ""}, {"$inc": {counter: 1}})
            if not d:
                return Response(status_code=204)
            event["title"] = d["title"]
        await db.visitor_sessions.update_one({"_id": body.sid}, {
            "$setOnInsert": {"first_at": t, "device": device_of(request.headers.get("user-agent", ""))},
            "$set": {"last_at": t, "page": body.page, "member": body.member, "left": False},
            "$inc": {"views": 1 if body.kind == "view" else 0},
            "$push": {"events": {"$each": [event], "$slice": -EVENTS_KEPT}}}, upsert=True)
        return Response(status_code=204)

    @router.get("/my-campaigns")
    async def my_campaigns(u: dict = Depends(current_user)):
        return [d["campaign_id"] async for d in db.campaign_joins.find({"user_id": u["id"]})]

    @router.post("/campaigns/{campaign_id}/join")
    async def join(campaign_id: str, u: dict = Depends(current_user)):
        c = await db.site_campaigns.find_one({**live_filter(), "id": campaign_id})
        if not c:
            raise HTTPException(404, "Kampanya bulunamadı ya da süresi doldu.")
        if not c.get("joinable"):
            raise HTTPException(400, "Bu kampanyada katılım kaydı alınmıyor.")
        await db.campaign_joins.update_one({"campaign_id": campaign_id, "user_id": u["id"]},
                                           {"$setOnInsert": {"at": now()}}, upsert=True)
        return {"joined": True}

    return router


async def ensure_site_indexes(db):
    await db.visitor_sessions.create_index("last_at", expireAfterSeconds=VISIT_DAYS * 86400)
    await db.visitor_sessions.create_index("first_at")
    await db.campaign_joins.create_index([("campaign_id", 1), ("user_id", 1)], unique=True)
    await db.legal_versions.create_index([("kind", 1), ("version", 1)], unique=True)
    await db.user_consents.create_index("user_id")
