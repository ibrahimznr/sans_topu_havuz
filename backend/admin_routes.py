"""Yönetim paneli (/api/admin): tüm uçlar yönetici hesabı ister (users.is_admin). İlk yönetici: scripts/create_admin.py"""
import asyncio
import io
import re
import uuid
from datetime import datetime, timedelta, timezone
from typing import Callable, Dict, List, Literal, Optional, Type

from bson import Binary
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from PIL import Image, ImageOps
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from site_common import (CONTENT, DEFAULT_SETTINGS, LEGAL_KINDS, LINK_RE, current_legal, get_settings, iso, jsonable,
                         live_filter, now)

ONLINE_S = 90  # site 30 saniyede bir nabız gönderir
PAGE_SIZE = 25
MAX_ITEMS = 100
MAX_UPLOAD = 8 * 1024 * 1024
MAX_SIDE = 1600
MAX_PIXELS = 40_000_000
PLACEHOLDER = "[DOLDURULACAK"
Theme = Literal["amber", "blue", "emerald", "rose", "violet", "slate"]
# Kullanıcı silinince birlikte silinen, kullanıcıya ait kayıtlar
USER_DATA = ("coupons", "plays", "play_limits", "iddaa_matches", "iddaa_coupons", "campaign_joins", "user_consents")


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Linked(Strict):
    image_id: Optional[str] = Field(default=None, pattern=r"^[0-9a-f]{32}$")
    theme: Theme = "amber"
    link: Optional[str] = None
    link_label: Optional[str] = Field(default=None, max_length=30)

    @field_validator("link")
    @classmethod
    def check_link(cls, v):
        if v and not LINK_RE.match(v):
            raise ValueError("Bağlantı bir site sayfası ya da http(s):// ile başlayan bir adres olmalı.")
        return v or None


class Scheduled(Strict):
    active: bool = True
    order: int = Field(default=0, ge=0, le=999)
    starts_at: Optional[datetime] = None
    ends_at: Optional[datetime] = None

    @field_validator("starts_at", "ends_at")
    @classmethod
    def to_utc(cls, v):
        return v and (v if v.tzinfo else v.replace(tzinfo=timezone.utc)).astimezone(timezone.utc)

    @model_validator(mode="after")
    def check_range(self):
        if self.starts_at and self.ends_at and self.ends_at <= self.starts_at:
            raise ValueError("Bitiş zamanı başlangıçtan sonra olmalı.")
        return self


class BannerIn(Linked, Scheduled):
    title: str = Field(min_length=1, max_length=80)
    text: Optional[str] = Field(default=None, max_length=200)


class Slide(Linked):
    heading: Optional[str] = Field(default=None, max_length=80)
    text: Optional[str] = Field(default=None, max_length=280)
    position: Literal["top", "center", "bottom"] = "bottom"
    seconds: int = Field(default=6, ge=3, le=20)

    @model_validator(mode="after")
    def not_empty(self):
        if not (self.image_id or self.heading or self.text):
            raise ValueError("Her sayfada görsel, başlık ya da metin olmalı.")
        return self


class StoryIn(Scheduled):
    title: str = Field(min_length=1, max_length=24)
    slides: List[Slide] = Field(min_length=1, max_length=10)


class CampaignIn(Linked, Scheduled):
    title: str = Field(min_length=1, max_length=100)
    summary: Optional[str] = Field(default=None, max_length=200)
    body: Optional[str] = Field(default=None, max_length=5000)
    joinable: bool = False


MODELS: Dict[str, Type[Scheduled]] = {"banners": BannerIn, "stories": StoryIn, "campaigns": CampaignIn}
Kind = Literal["banners", "stories", "campaigns"]
LegalKind = Literal["aydinlatma", "sozlesme", "gizlilik"]


class UserPatch(Strict):
    blocked: Optional[bool] = None
    is_admin: Optional[bool] = None


class SettingsIn(Strict):
    registration_open: bool
    visitor_tracking: bool
    contact_email: Optional[str] = Field(default=None, max_length=254, pattern=r"^([^@\s]+@[^@\s]+\.[^@\s]+)?$")
    announcement: Optional[str] = Field(default=None, max_length=200)
    sanstopu_column_price: Optional[float] = Field(default=None, gt=0, le=10000)  # verilmezse değişmez


class LegalIn(Strict):
    title: str = Field(min_length=3, max_length=120)
    body: str = Field(max_length=60000)


def to_webp(data: bytes) -> tuple:
    """Yeniden kodlar: konum vb. EXIF bilgisi ve görsel olmayan içerik saklanmaz."""
    try:
        img = Image.open(io.BytesIO(data), formats=("JPEG", "PNG", "WEBP"))
        if img.width * img.height > MAX_PIXELS:
            raise ValueError("Görsel çok büyük (en fazla 40 megapiksel).")
        img = ImageOps.exif_transpose(img)
        img = img.convert("RGBA" if img.mode in ("RGBA", "LA", "P") else "RGB")
    except ValueError:
        raise
    except Exception:
        raise ValueError("Dosya okunamadı. JPG, PNG ya da WebP yükleyin.")
    img.thumbnail((MAX_SIDE, MAX_SIDE))
    out = io.BytesIO()
    img.save(out, "WEBP", quality=84)
    return out.getvalue(), img.width, img.height


def make_admin_router(db, current_user: Callable) -> APIRouter:
    async def admin(u: dict = Depends(current_user)) -> dict:
        if not u.get("is_admin"):
            raise HTTPException(403, "Bu sayfa yalnızca yöneticilere açıktır.")
        return u

    router = APIRouter(prefix="/api/admin", dependencies=[Depends(admin)])

    async def log(u: dict, action: str, target: str):
        await db.admin_log.insert_one({"at": now(), "admin": u["email"], "action": action, "target": target[:160]})

    def user_row(u: dict) -> dict:
        return {"id": u["id"], "email": u["email"], "name": u.get("name"), "created_at": u.get("created_at"),
                "last_login_at": iso(u.get("last_login_at")), "is_admin": bool(u.get("is_admin")),
                "blocked": bool(u.get("blocked"))}

    async def games_of(ids: List[str]) -> dict:
        """Kullanıcı → oyun → kayıtlı kupon sayısı. Oynanan oyunlar kaydedilen kuponlardan çıkarılır."""
        out = {i: {"sanstopu": 0, "superloto": 0, "iddaa": 0} for i in ids}
        match = {"$match": {"user_id": {"$in": ids}}}
        async for r in db.coupons.aggregate([match, {"$group": {
                "_id": {"u": "$user_id", "g": {"$ifNull": ["$game", "sanstopu"]}}, "n": {"$sum": 1}}}]):
            out[r["_id"]["u"]][r["_id"]["g"]] = r["n"]
        async for r in db.iddaa_coupons.aggregate([match, {"$group": {"_id": "$user_id", "n": {"$sum": 1}}}]):
            out[r["_id"]]["iddaa"] = r["n"]
        return out

    async def find_user(user_id: str) -> dict:
        u = await db.users.find_one({"id": user_id}, {"_id": 0, "password_hash": 0})
        if not u:
            raise HTTPException(404, "Kullanıcı bulunamadı.")
        return u

    @router.get("/me")
    async def me(u: dict = Depends(admin)):
        return {"id": u["id"], "email": u["email"], "name": u.get("name")}

    @router.get("/overview")
    async def overview():
        t = now()
        online = {"last_at": {"$gte": t - timedelta(seconds=ONLINE_S)}, "left": {"$ne": True}}
        week = (t - timedelta(days=7)).isoformat()
        # Günler Türkiye saatine göre
        start = (t + timedelta(hours=3)).replace(hour=0, minute=0, second=0, microsecond=0) - timedelta(days=13, hours=3)
        rows = await db.visitor_sessions.aggregate([
            {"$match": {"first_at": {"$gte": start}}},
            {"$group": {"_id": {"$dateToString": {"date": "$first_at", "format": "%Y-%m-%d", "timezone": "+03:00"}},
                        "n": {"$sum": 1}}}]).to_list(None)
        per_day = {r["_id"]: r["n"] for r in rows}
        days = [(start + timedelta(days=i, hours=3)).strftime("%Y-%m-%d") for i in range(14)]
        by_game = {"sanstopu": 0, "superloto": 0}
        async for r in db.coupons.aggregate([{"$group": {"_id": {"$ifNull": ["$game", "sanstopu"]}, "n": {"$sum": 1}}}]):
            by_game[r["_id"]] = r["n"]
        by_game["iddaa"] = await db.iddaa_coupons.count_documents({})
        live = live_filter()
        return {
            "users": await db.users.count_documents({}),
            "new_users": await db.users.count_documents({"created_at": {"$gte": week}}),
            "online_guests": await db.visitor_sessions.count_documents({**online, "member": False}),
            "online_members": await db.visitor_sessions.count_documents({**online, "member": True}),
            "coupons": by_game,
            "live": {k: await db[c].count_documents(live) for k, c in CONTENT.items()},
            "visits": [{"day": d, "n": per_day.get(d, 0)} for d in days],
            "missing_legal": [t for k, t in LEGAL_KINDS.items() if not await current_legal(db, k)],
        }

    # ---------- Kullanıcılar ----------
    @router.get("/users")
    async def list_users(q: str = Query("", max_length=100), page: int = Query(1, ge=1),
                         status: Literal["all", "admin", "blocked"] = "all"):
        flt: dict = {}
        if q.strip():
            rx = {"$regex": re.escape(q.strip()), "$options": "i"}
            flt["$or"] = [{"email": rx}, {"name": rx}]
        if status != "all":
            flt["is_admin" if status == "admin" else "blocked"] = True
        total = await db.users.count_documents(flt)
        rows = await db.users.find(flt, {"_id": 0, "password_hash": 0}).sort("created_at", -1) \
            .skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE).to_list(None)
        games = await games_of([r["id"] for r in rows])
        return {"total": total, "page": page, "page_size": PAGE_SIZE,
                "items": [{**user_row(r), "games": games[r["id"]]} for r in rows]}

    @router.get("/users/{user_id}")
    async def user_detail(user_id: str):
        u = await find_user(user_id)
        coupons = await db.coupons.find({"user_id": user_id}, {"_id": 0}).sort("updated_at", -1).to_list(20)
        bets = await db.iddaa_coupons.find({"user_id": user_id}, {"_id": 0}).sort("created_at", -1).to_list(20)
        joins = await db.campaign_joins.find({"user_id": user_id}).to_list(100)
        names = {c["id"]: c["title"] async for c in db.site_campaigns.find({"id": {"$in": [j["campaign_id"] for j in joins]}})}
        return {
            **user_row(u), "games": (await games_of([user_id]))[user_id],
            "iddaa_matches": await db.iddaa_matches.count_documents({"user_id": user_id}),
            "coupons": [{"name": c["name"], "game": c.get("game") or "sanstopu", "columns": len(c["columns"]),
                         "at": c.get("updated_at") or c.get("created_at")} for c in coupons],
            "iddaa_coupons": [{"name": c.get("name"), "selections": len(c.get("selections") or []),
                               "at": c.get("updated_at") or c.get("created_at")} for c in bets],
            "campaigns": [{"title": names.get(j["campaign_id"], "Silinmiş kampanya"), "at": iso(j["at"])} for j in joins],
            "consents": [jsonable(c) for c in await db.user_consents.find({"user_id": user_id}).sort("at", -1).to_list(50)],
        }

    @router.patch("/users/{user_id}")
    async def patch_user(user_id: str, body: UserPatch, u: dict = Depends(admin)):
        target = await find_user(user_id)
        if user_id == u["id"]:
            raise HTTPException(400, "Kendi hesabınızın yetkisini ya da durumunu değiştiremezsiniz.")
        upd = body.model_dump(exclude_none=True)
        if not upd:
            raise HTTPException(400, "Değişiklik gönderilmedi.")
        after = {**target, **upd}
        if after.get("is_admin") and after.get("blocked"):
            raise HTTPException(400, "Yönetici hesabı engellenemez; önce yönetici yetkisini kaldırın.")
        await db.users.update_one({"id": user_id}, {"$set": upd})
        if "blocked" in upd:
            await log(u, "Hesap engellendi" if upd["blocked"] else "Hesap engeli kaldırıldı", target["email"])
        if "is_admin" in upd:
            await log(u, "Yönetici yetkisi verildi" if upd["is_admin"] else "Yönetici yetkisi kaldırıldı", target["email"])
        return user_row(after)

    @router.delete("/users/{user_id}")
    async def delete_user(user_id: str, u: dict = Depends(admin)):
        target = await find_user(user_id)
        if user_id == u["id"] or target.get("is_admin"):
            raise HTTPException(400, "Yönetici hesabı silinemez; önce yönetici yetkisini kaldırın.")
        await db.users.delete_one({"id": user_id})  # önce hesap: oturumu anında geçersiz olur
        for c in USER_DATA:
            await db[c].delete_many({"user_id": user_id})
        await log(u, "Hesap silindi", user_id)  # silinen kişinin e-postası günlükte kalmasın
        return {"deleted": True}

    # ---------- Canlı ziyaretçiler ----------
    @router.get("/visitors")
    async def visitors(who: Literal["guest", "member", "all"] = "guest"):
        t = now()
        flt = {} if who == "all" else {"member": who == "member"}
        rows = await db.visitor_sessions.find({**flt, "last_at": {"$gte": t - timedelta(hours=24)}}) \
            .sort("last_at", -1).to_list(100)
        edge = (t - timedelta(seconds=ONLINE_S)).replace(tzinfo=None)
        items = [{"key": r["_id"][:6], "device": r.get("device"), "page": r.get("page"), "member": r["member"],
                  "views": r.get("views", 0), "first_at": iso(r["first_at"]), "last_at": iso(r["last_at"]),
                  "online": r["last_at"] >= edge and not r.get("left"),
                  "events": [jsonable(e) for e in reversed(r.get("events") or [])]} for r in rows]
        pages: dict = {}
        for i in items:
            if i["online"]:
                pages[i["page"]] = pages.get(i["page"], 0) + 1
        items.sort(key=lambda i: not i["online"])
        return {"online": sum(i["online"] for i in items), "last_day": await db.visitor_sessions.count_documents(
            {**flt, "last_at": {"$gte": t - timedelta(hours=24)}}), "pages": pages, "items": items}

    # ---------- Görseller ----------
    async def collect_garbage():
        """Hiçbir içerikte kullanılmayan, bir günden eski görselleri siler."""
        used = set()
        for c in CONTENT.values():
            async for d in db[c].find({}, {"image_id": 1, "slides.image_id": 1}):
                used.update(x for x in [d.get("image_id"), *(s.get("image_id") for s in d.get("slides") or [])] if x)
        await db.site_media.delete_many({"_id": {"$nin": list(used)}, "at": {"$lt": now() - timedelta(days=1)}})

    @router.post("/media")
    async def upload(file: UploadFile = File(...)):
        data = await file.read(MAX_UPLOAD + 1)
        if len(data) > MAX_UPLOAD:
            raise HTTPException(400, "Görsel en fazla 8 MB olabilir.")
        try:
            out, w, h = await asyncio.to_thread(to_webp, data)
        except ValueError as e:
            raise HTTPException(400, str(e))
        media_id = uuid.uuid4().hex
        await db.site_media.insert_one({"_id": media_id, "data": Binary(out), "at": now()})
        await collect_garbage()
        return {"id": media_id, "width": w, "height": h}

    # ---------- Banner / hikâye / kampanya ----------
    LABEL = {"banners": "Banner", "stories": "Hikâye", "campaigns": "Kampanya"}

    async def parse(kind: str, raw: dict) -> dict:
        try:
            data = MODELS[kind].model_validate(raw).model_dump()
        except ValueError as e:  # pydantic ValidationError
            err = e.errors()[0]
            msg = err["msg"].replace("Value error, ", "") if err["type"] == "value_error" else \
                f"{' › '.join(str(x) for x in err['loc'])}: {err['msg']}"
            raise HTTPException(422, msg)
        ids = {x for x in [data.get("image_id"), *(s["image_id"] for s in data.get("slides") or [])] if x}
        if await db.site_media.count_documents({"_id": {"$in": list(ids)}}) != len(ids):
            raise HTTPException(400, "Görsel bulunamadı, lütfen yeniden yükleyin.")
        return data

    def with_state(d: dict) -> dict:
        t = now().replace(tzinfo=None)
        naive = {k: (d[k].replace(tzinfo=None) if d.get(k) else None) for k in ("starts_at", "ends_at")}
        state = "off" if not d["active"] else "ended" if naive["ends_at"] and naive["ends_at"] <= t else \
            "planned" if naive["starts_at"] and naive["starts_at"] > t else "live"
        return {**jsonable(d), "state": state}

    @router.get("/content/{kind}")
    async def list_content(kind: Kind):
        rows = await db[CONTENT[kind]].find({}).sort([("order", 1), ("created_at", -1)]).to_list(None)
        out = [with_state(r) for r in rows]
        if kind == "campaigns":
            joins = {r["_id"]: r["n"] async for r in db.campaign_joins.aggregate(
                [{"$group": {"_id": "$campaign_id", "n": {"$sum": 1}}}])}
            for r in out:
                r["joins"] = joins.get(r["id"], 0)
        return out

    @router.post("/content/{kind}")
    async def create_content(kind: Kind, body: dict, u: dict = Depends(admin)):
        data = await parse(kind, body)
        if await db[CONTENT[kind]].count_documents({}) >= MAX_ITEMS:
            raise HTTPException(400, f"En fazla {MAX_ITEMS} kayıt olabilir; önce eskileri silin.")
        doc = {"id": uuid.uuid4().hex, **data, "clicks": 0, "views": 0, "created_at": now(), "updated_at": now()}
        await db[CONTENT[kind]].insert_one(dict(doc))
        await log(u, f"{LABEL[kind]} oluşturuldu", doc["title"])
        return with_state(doc)

    @router.put("/content/{kind}/{item_id}")
    async def update_content(kind: Kind, item_id: str, body: dict, u: dict = Depends(admin)):
        data = await parse(kind, body)
        doc = await db[CONTENT[kind]].find_one_and_update({"id": item_id}, {"$set": {**data, "updated_at": now()}},
                                                          return_document=ReturnDocument.AFTER)
        if not doc:
            raise HTTPException(404, "Kayıt bulunamadı.")
        await log(u, f"{LABEL[kind]} güncellendi", doc["title"])
        return with_state(doc)

    @router.delete("/content/{kind}/{item_id}")
    async def delete_content(kind: Kind, item_id: str, u: dict = Depends(admin)):
        doc = await db[CONTENT[kind]].find_one_and_delete({"id": item_id})
        if not doc:
            raise HTTPException(404, "Kayıt bulunamadı.")
        if kind == "campaigns":
            await db.campaign_joins.delete_many({"campaign_id": item_id})
        await collect_garbage()
        await log(u, f"{LABEL[kind]} silindi", doc["title"])
        return {"deleted": True}

    @router.get("/campaigns/{campaign_id}/joins")
    async def campaign_joins(campaign_id: str):
        joins = await db.campaign_joins.find({"campaign_id": campaign_id}).sort("at", -1).to_list(1000)
        users = {u["id"]: u async for u in db.users.find({"id": {"$in": [j["user_id"] for j in joins]}})}
        return [{"id": j["user_id"], "email": users[j["user_id"]]["email"], "name": users[j["user_id"]].get("name"),
                 "at": iso(j["at"])} for j in joins if j["user_id"] in users]

    # ---------- Ayarlar ve yasal metinler ----------
    @router.get("/settings")
    async def read_settings():
        return await get_settings(db)

    @router.put("/settings")
    async def write_settings(body: SettingsIn, u: dict = Depends(admin)):
        data = {k: (v or None) if DEFAULT_SETTINGS[k] is None else v for k, v in body.model_dump().items()
                if not (k == "sanstopu_column_price" and v is None)}
        await db.site_settings.update_one({"_id": "site"}, {"$set": data}, upsert=True)
        await log(u, "Site ayarları güncellendi", "Ayarlar")
        return await get_settings(db)

    @router.get("/legal")
    async def list_legal():
        out = []
        for kind, title in LEGAL_KINDS.items():
            versions = await db.legal_versions.find({"kind": kind}, {"_id": 0}).sort("version", -1).to_list(None)
            draft = await db.legal_drafts.find_one({"_id": kind}) or {}
            live = versions[0] if versions else {}
            out.append({"kind": kind, "name": title,
                        "title": draft.get("title") or live.get("title") or title,
                        "body": draft["body"] if "body" in draft else live.get("body", ""),
                        "has_draft": bool(draft), "versions": [jsonable(v) for v in versions]})
        return out

    @router.put("/legal/{kind}")
    async def save_draft(kind: LegalKind, body: LegalIn):
        await db.legal_drafts.replace_one({"_id": kind}, {"_id": kind, **body.model_dump(), "at": now()}, upsert=True)
        return {"saved": True}

    @router.post("/legal/{kind}/publish")
    async def publish(kind: LegalKind, body: LegalIn, u: dict = Depends(admin)):
        """Yayınlanan sürüm değişmez; düzeltme yeni sürüm olur. Üyelerin onayı sürüm numarasıyla saklanır."""
        if len(body.body) < 50:
            raise HTTPException(400, "Metin yayınlamak için çok kısa.")
        if PLACEHOLDER in body.body or PLACEHOLDER in body.title:
            raise HTTPException(400, "Metinde doldurulmamış [DOLDURULACAK …] alanları var.")
        last = await current_legal(db, kind)
        if last and (last["title"], last["body"]) == (body.title, body.body):
            raise HTTPException(400, "Metin yayındaki sürümle aynı.")
        version = (last["version"] if last else 0) + 1
        try:
            await db.legal_versions.insert_one({"kind": kind, "version": version, **body.model_dump(),
                                                "published_at": now(), "published_by": u["email"]})
        except DuplicateKeyError:
            raise HTTPException(409, "Metin aynı anda başka bir yerden yayınlandı, sayfayı yenileyin.")
        await db.legal_drafts.delete_one({"_id": kind})
        await log(u, "Yasal metin yayınlandı", f"{body.title} (sürüm {version})")
        return {"version": version}

    @router.get("/log")
    async def read_log():
        return [jsonable(d) for d in await db.admin_log.find({}).sort("at", -1).to_list(100)]

    return router
