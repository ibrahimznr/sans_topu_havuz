"""Taslak kuponlar: yalnızca sahibine görünür. Kuponda havuz ID'si tutulmaz, yalnızca kolonların sayıları."""
import asyncio
import re
import secrets
import time
import unicodedata
import uuid
from datetime import datetime, timezone
from typing import Callable, List, Literal, Optional
from urllib.parse import quote

import numpy as np
from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from coupon_optimizer import optimize, unique_candidates
from coupon_render import render, render_result
from prize_odds import TOTAL_FIVES, three_plus_count

MAX_COLUMNS = 20
MAX_COUPONS = 200
LOCKED = "Bu kupon oynandı olarak işaretli, kolonları kilitli. Değiştirmek için önce işareti geri alın."
SCANS_PER_MINUTE = 10   # IP başına; yazı tanıma işlemciyi yorar
SCAN_QUEUE = 5          # aynı anda bekleyen en fazla tarama
OPTIMIZE_PER_MINUTE = 30  # IP başına
OPTIMIZE_QUEUE = 8        # aynı anda bekleyen en fazla hesap (her biri ~1 sn)
EXPORT_TYPES = {"pdf": "application/pdf", "png": "image/png", "jpg": "image/jpeg"}
ExportFormat = Literal["pdf", "png", "jpg"]
Game = Literal["sanstopu", "superloto"]
# Kupon tek bir oyunun kolonlarını taşır. Şans Topu: 5 sayı (1–34) + artı top (1–14); Süper Loto: 6 sayı (1–60).
GAME_RULES = {"sanstopu": {"pick": 5, "max": 34, "bonus_max": 14, "draws": "draws"},
              "superloto": {"pick": 6, "max": 60, "bonus_max": None, "draws": "superloto_draws"}}


def game_of(d: dict) -> str:
    return d.get("game") or "sanstopu"  # oyun alanı eklenmeden önceki kuponlar Şans Topu'dur


def numbers_only(columns: List[dict]) -> List[dict]:
    """Çıktı ve paylaşımda yalnızca kolonun güncel sayıları yer alır; havuzdaki artı top ve etiketi yer almaz."""
    return [{k: c[k] for k in ("main_numbers", "bonus_number") if k in c} for c in columns]


def file_stem(name: str) -> str:
    ascii_name = unicodedata.normalize("NFKD", name.replace("ı", "i").replace("İ", "I")).encode("ascii", "ignore").decode()
    return re.sub(r"[^A-Za-z0-9]+", "_", ascii_name).strip("_")[:60] or "kupon"


async def export_response(name: str, columns: List[dict], fmt: str, draw_doc: Optional[dict] = None,
                          game: str = "sanstopu") -> Response:
    columns = numbers_only(columns)
    if draw_doc:
        data = await asyncio.to_thread(render_result, name, columns, draw_doc, fmt, game)
        stem = file_stem(name) + "_sonuc"
    else:
        data = await asyncio.to_thread(render, name, columns, fmt, game)
        stem = file_stem(name)
    disp = f"attachment; filename={stem}.{fmt}; filename*=UTF-8''{quote(stem)}.{fmt}"
    return Response(data, media_type=EXPORT_TYPES[fmt], headers={"Content-Disposition": disp})


class Column(BaseModel):
    # extra="forbid": istemci kolona ID vb. ek alan gönderirse reddedilir, veritabanına girmez.
    model_config = ConfigDict(extra="forbid")
    main_numbers: List[int] = Field(min_length=5, max_length=6)
    bonus_number: Optional[int] = None  # Süper Loto'da yok
    # Yalnızca artı topu havuzdakinden farklı kolonda: havuzdaki değer ve nasıl değiştiği
    source_bonus: Optional[int] = Field(default=None, ge=1, le=14)
    bonus_by: Optional[Literal["dengeli", "elle"]] = None

    @field_validator("main_numbers")
    @classmethod
    def sort_main(cls, v):
        return sorted(v)


class CouponIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: Optional[str] = Field(default=None, max_length=80)
    game: Game = "sanstopu"
    columns: List[Column] = Field(min_length=1, max_length=MAX_COLUMNS)

    @model_validator(mode="after")
    def check_columns_for_game(self):
        rule = GAME_RULES[self.game]
        pick, top, bonus_max = rule["pick"], rule["max"], rule["bonus_max"]
        for c in self.columns:
            if len(c.main_numbers) != pick:
                raise ValueError(f"Her kolonda {pick} sayı olmalıdır.")
            if any(n < 1 or n > top for n in c.main_numbers):
                raise ValueError(f"{'Ana sayılar' if bonus_max else 'Sayılar'} 1-{top} arasında olmalıdır.")
            if len(set(c.main_numbers)) != pick:
                raise ValueError(f"{'Ana sayılar' if bonus_max else 'Sayılar'} birbirinden farklı olmalıdır.")
            if bonus_max and not (c.bonus_number and 1 <= c.bonus_number <= bonus_max):
                raise ValueError(f"Artı top 1-{bonus_max} arasında olmalıdır.")
            if (c.source_bonus is None) != (c.bonus_by is None):
                raise ValueError("Artı top etiketi eksik.")
            if not bonus_max and (c.bonus_number is not None or c.source_bonus is not None):
                raise ValueError("Süper Loto kolonunda artı top olmaz.")
        return self

    def column_docs(self) -> List[dict]:
        return [c.model_dump(exclude_none=True) for c in self.columns]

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


class FivesIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    fives: List[List[int]] = Field(min_length=1, max_length=MAX_COLUMNS)

    @field_validator("fives")
    @classmethod
    def check(cls, fives):
        if any(len(f) != 5 or len(set(f)) != 5 or min(f) < 1 or max(f) > 34 for f in fives):
            raise ValueError("Her kolonda 1-34 arasında 5 farklı ana sayı olmalıdır.")
        return fives


class OptimizeIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    count: int = Field(default=20, ge=1, le=MAX_COLUMNS)  # kupondaki toplam kolon (sabit kolonlar dahil)
    candidates: Literal[100, 500, 1000] = 500
    ids: Optional[List[int]] = Field(default=None, max_length=50000)  # Toplu ID Sorgu listesi; yoksa havuzdan rastgele
    avoid_low: bool = True
    fixed: List[List[int]] = Field(default_factory=list, max_length=MAX_COLUMNS)  # kuponda aynen kalan ana sayılar

    @field_validator("fixed")
    @classmethod
    def check(cls, fixed):
        return FivesIn.check(fixed) if fixed else fixed


class ResultExportIn(CouponIn):
    # Ekranda görülen çekilişle aynı sonucu üretmek için; verilmezse en son çekiliş kullanılır.
    draw_id: Optional[str] = Field(default=None, max_length=64)


def make_coupons_router(db, current_user: Callable, pool: dict, decode: Callable, optional_user: Callable, guard) -> APIRouter:
    """pool: bellekteki Şans Topu havuzu (yalnızca okunur), decode: havuz anahtarı → (ana sayılar, artı top)"""
    col = db.coupons
    router = APIRouter(prefix="/api/coupons")

    def public(d: dict) -> dict:
        out = {k: d[k] for k in ("id", "name", "status", "columns", "created_at", "updated_at")}
        out["game"] = game_of(d)
        out["share_token"] = d.get("share_token")
        return out

    def shared_view(d: dict) -> dict:
        # Bağlantıyı açan herkes görür: sahibi, kupon id'si, e-posta vb. yok; yalnızca ad ve kolon sayıları.
        # Kuponun oynanıp oynanmadığı da harcama bilgisidir: durum hep "taslak" görünür.
        return {"name": d["name"], "game": game_of(d), "status": "taslak", "columns": numbers_only(d["columns"]),
                "updated_at": d["updated_at"]}

    async def find_shared(token: str) -> dict:
        d = await col.find_one({"share_token": token}, {"_id": 0}) if 16 <= len(token) <= 64 else None
        if not d:
            raise HTTPException(404, "Paylaşılan kupon bulunamadı ya da paylaşım kaldırıldı.")
        return d

    async def find_draw(draw_id: Optional[str], game: str = "sanstopu") -> dict:
        draws = db[GAME_RULES[game]["draws"]]
        proj = {"_id": 0, "draw_date": 1, "main_numbers": 1, "bonus_number": 1}
        draw_doc = await draws.find_one({"id": draw_id}, proj) if draw_id else None
        if draw_id and not draw_doc:
            raise HTTPException(404, "Çekiliş bulunamadı; silinmiş olabilir.")  # başka tarihin sonucu verilmez
        if not draw_doc:
            draw_doc = await draws.find_one({}, proj, sort=[("draw_date", -1), ("created_at", -1)])
        if not draw_doc:
            raise HTTPException(400, "Henüz çekiliş girilmedi.")
        return draw_doc

    # ---- Kupon karnesi (giriş gerektirmez) ----
    @router.post("/three-plus")
    def three_plus(body: FivesIn):
        """Şans Topu: en az bir kolonda 3+ ana sayı tutma ihtimali; 278.256 beşlinin tamamı taranır, sonuç önbelleklenir."""
        count = three_plus_count(body.fives)
        return {"count": count, "total": TOTAL_FIVES, "p3": count / TOTAL_FIVES}

    # ---- Kupon optimize edici (giriş gerektirmez; havuz yalnızca okunur, hiçbir şey kaydedilmez) ----
    optimize_lock = asyncio.Lock()
    optimizing = {"waiting": 0, "minute": 0, "ips": {}}

    def pick_columns(body: OptimizeIn, keys: np.ndarray) -> dict:
        rng = np.random.default_rng()
        if body.ids is None:
            # Kuponda olanlar elenince de istenen sayıda aday kalsın
            order = rng.choice(keys.size, size=min(keys.size, body.candidates + len(body.fixed)), replace=False)
        else:
            ids = np.unique(np.array([i for i in body.ids if 1 <= i <= keys.size], dtype=np.int64))
            order = rng.permutation(ids) - 1
            order = order[:body.candidates + len(body.fixed)]
        columns = [decode(k) for k in keys[order]]
        columns = [columns[i] for i in unique_candidates([m for m, _ in columns], body.fixed)][:body.candidates]
        need = body.count - len(body.fixed)
        if len(columns) < need:
            where = "Toplu ID Sorgu listenizde" if body.ids is not None else "Havuzda"
            raise HTTPException(400, f"{where} {len(columns)} uygun aday var, {need} kolon seçmek için yeterli değil. "
                                     + ("Listeye ID ekleyin ya da kolon sayısını azaltın." if body.ids is not None
                                        else "Kolon sayısını azaltın ya da havuzun tamamını üretin."))
        res = optimize([m for m, _ in columns], need, body.fixed, body.avoid_low)
        return {"columns": [{"main_numbers": columns[i][0], "bonus_number": columns[i][1]} for i in res["chosen"]],
                "candidates": len(columns), "p3": res["p3"]}

    @router.post("/optimize")
    async def optimize_coupon(request: Request, body: OptimizeIn, u: Optional[dict] = Depends(optional_user)):
        """Adaylardan ortak sayısı az, sayıları dengeli kullanan kolonları önerir."""
        await guard.check_create(u)
        minute, ip = int(time.time() // 60), request.client.host if request.client else "-"
        if optimizing["minute"] != minute:
            optimizing.update(minute=minute, ips={})
        optimizing["ips"][ip] = optimizing["ips"].get(ip, 0) + 1
        if optimizing["ips"][ip] > OPTIMIZE_PER_MINUTE:
            raise HTTPException(429, "Çok sık denediniz. Lütfen bir dakika sonra tekrar deneyin.")
        keys = pool["keys"]
        if not keys.size:
            raise HTTPException(409, "Önce havuzu üretin.")
        if body.count <= len(body.fixed):
            raise HTTPException(400, "Kolon sayısı kupondaki mevcut kolonlardan fazla olmalıdır.")
        if optimizing["waiting"] >= OPTIMIZE_QUEUE:
            raise HTTPException(503, "Şu anda çok sayıda kupon hesaplanıyor. Lütfen biraz sonra tekrar deneyin.")
        optimizing["waiting"] += 1
        try:
            async with optimize_lock:
                return await asyncio.to_thread(pick_columns, body, keys)
        finally:
            optimizing["waiting"] -= 1

    # ---- Dışarıdan kupon aktarma (giriş gerektirmez; dosya kaydedilmez) ----
    scan_lock = asyncio.Lock()
    scans = {"waiting": 0, "minute": 0, "ips": {}}

    @router.post("/scan")
    async def scan_file(request: Request, file: UploadFile = File(...), game: Game = Query("sanstopu"),
                        rotate: int = Query(0, ge=0, le=270, multiple_of=90), u: Optional[dict] = Depends(optional_user)):
        """Dosyadaki kolonları okur, hiçbir şey kaydetmez. Emin olunmayan satırlar ok=False döner."""
        await guard.check_create(u)
        import coupon_scan  # yazı tanıma paketleri yalnızca kullanılınca yüklensin
        minute, ip = int(time.time() // 60), request.client.host if request.client else "-"
        if scans["minute"] != minute:
            scans.update(minute=minute, ips={})
        scans["ips"][ip] = scans["ips"].get(ip, 0) + 1
        if scans["ips"][ip] > SCANS_PER_MINUTE:
            raise HTTPException(429, "Çok sık tarama yaptınız. Lütfen bir dakika sonra tekrar deneyin.")
        data = await file.read(coupon_scan.MAX_BYTES + 1)
        if len(data) > coupon_scan.MAX_BYTES:
            raise HTTPException(400, "Dosya en fazla 10 MB olabilir.")
        if scans["waiting"] >= SCAN_QUEUE:
            raise HTTPException(503, "Şu anda çok sayıda kupon taranıyor. Lütfen biraz sonra tekrar deneyin.")
        scans["waiting"] += 1
        try:
            async with scan_lock:  # sırayla: PDF okuyucu ve yazı tanıma aynı anda tek iş yapar
                return await asyncio.to_thread(coupon_scan.scan, data, game, rotate)
        except coupon_scan.ScanError as e:
            raise HTTPException(400, str(e))
        finally:
            scans["waiting"] -= 1

    # ---- Salt okunur paylaşım (giriş gerektirmez) ----
    @router.get("/shared/{token}")
    async def get_shared(token: str):
        return shared_view(await find_shared(token))

    @router.get("/shared/{token}/export")
    async def export_shared(token: str, format: ExportFormat = Query("pdf")):
        d = await find_shared(token)
        return await export_response(d["name"], d["columns"], format, game=game_of(d))

    @router.get("/shared/{token}/result-export")
    async def export_shared_result(token: str, format: ExportFormat = Query("pdf"),
                                   draw_id: Optional[str] = Query(None, max_length=64)):
        d = await find_shared(token)
        return await export_response(d["name"], d["columns"], format, await find_draw(draw_id, game_of(d)), game_of(d))

    async def missing_or_locked(coupon_id: str, user_id: str):
        if await col.find_one({"id": coupon_id, "user_id": user_id}, {"_id": 1}):
            raise HTTPException(409, LOCKED)
        raise HTTPException(404, "Kupon bulunamadı.")

    def default_name() -> str:
        return "Taslak " + datetime.now().strftime("%d.%m.%Y %H:%M")

    @router.get("")
    async def list_coupons(u: dict = Depends(current_user)):
        docs = await col.find({"user_id": u["id"]}, {"_id": 0}).sort("updated_at", -1).to_list(MAX_COUPONS)
        plays = {p["coupon_id"]: p async for p in db.plays.find(
            {"user_id": u["id"], "kind": "coupon"},
            {"_id": 0, "id": 1, "coupon_id": 1, "date": 1, "paid": 1, "group_id": 1, "group_name": 1})}
        return [{**public(d), "play": plays.get(d["id"])} for d in docs]

    @router.post("")
    async def create_coupon(body: CouponIn, u: dict = Depends(current_user)):
        await guard.check_create(u)
        if await col.count_documents({"user_id": u["id"]}) >= MAX_COUPONS:
            raise HTTPException(400, f"En fazla {MAX_COUPONS} taslak kupon saklanabilir. Eskileri silin.")
        now = datetime.now(timezone.utc).isoformat()
        d = {"id": str(uuid.uuid4()), "user_id": u["id"], "name": (body.name or "").strip() or default_name(),
             "game": body.game, "status": "taslak", "columns": body.column_docs(), "created_at": now, "updated_at": now}
        await col.insert_one(dict(d))
        return public(d)

    @router.post("/export")
    async def export_unsaved(body: CouponIn, format: ExportFormat = Query("pdf"), u: dict = Depends(current_user)):
        """Henüz kaydedilmemiş açık kuponu dışa aktarır; hiçbir şey saklanmaz."""
        await guard.check_create(u)
        return await export_response((body.name or "").strip() or default_name(), body.column_docs(), format,
                                     game=body.game)

    @router.post("/result-export")
    async def export_result(body: ResultExportIn, format: ExportFormat = Query("pdf"), u: dict = Depends(current_user)):
        """Kuponun seçilen (verilmezse son) çekilişe göre sonucunu (isabetler renkli) dışa aktarır; hiçbir şey saklanmaz."""
        return await export_response((body.name or "").strip() or default_name(), body.column_docs(), format,
                                     await find_draw(body.draw_id, body.game), body.game)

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
        return await export_response(d["name"], d["columns"], format, game=game_of(d))

    @router.put("/{coupon_id}")
    async def update_coupon(coupon_id: str, body: CouponIn, u: dict = Depends(current_user)):
        old = await col.find_one({"id": coupon_id, "user_id": u["id"]}, {"_id": 0, "game": 1, "columns": 1})
        if old and (game_of(old), old["columns"]) != (body.game, body.column_docs()):
            await guard.check_create(u)  # eski taslağın kolonlarını değiştirmek de yeni kupon demektir; ad değişebilir
        upd = {"game": body.game, "columns": body.column_docs(), "updated_at": datetime.now(timezone.utc).isoformat()}
        if (body.name or "").strip():
            upd["name"] = body.name.strip()
        res = await col.find_one_and_update({"id": coupon_id, "user_id": u["id"], "status": {"$ne": "oynandi"}}, {"$set": upd},
                                            projection={"_id": 0}, return_document=True)
        if not res:
            await missing_or_locked(coupon_id, u["id"])
        return public(res)

    @router.delete("/{coupon_id}")
    async def delete_coupon(coupon_id: str, u: dict = Depends(current_user)):
        res = await col.delete_one({"id": coupon_id, "user_id": u["id"], "status": {"$ne": "oynandi"}})
        if not res.deleted_count:
            await missing_or_locked(coupon_id, u["id"])
        return {"deleted": True}

    return router
