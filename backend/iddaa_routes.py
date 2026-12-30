"""İddaa: elle girilen maçlar (resmî kod, oranlar), tahmin kuponları, maç sonuçları ve sonuç kuponu.

Maçlar ve kuponlar yalnızca sahibine görünür; tüm uçlar giriş ister (salt okunur paylaşım bağlantısı hariç).
Kupon, tahmini ve kaydedildiği andaki oranı saklar; maç bilgisi ve skor maç kaydından okunur, böylece sonuç
girilince kupon kendiliğinden sonuçlanır.
"""
import asyncio
import secrets
import uuid
from datetime import date, datetime, timezone
from decimal import ROUND_HALF_UP, Decimal, localcontext
from typing import Callable, Dict, List, Literal, Optional
from urllib.parse import quote

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator, model_validator

from coupons_routes import EXPORT_TYPES, ExportFormat, file_stem
from iddaa_excel import MAX_BYTES, XLSX_MIME, build_template, read_rows
from iddaa_render import render_iddaa

MAX_MATCHES = 500
MAX_COUPONS = 200
MAX_SELECTIONS = 20
MAX_PREDICTIONS = 60
CUSTOM = "DIGER"  # listede olmayan bahis türü: tahmin metni serbest, sonucu elle işaretlenir

RESULT_1X2 = ["1", "X", "2"]
MARKETS = {
    "MS": ("Maç Sonucu", RESULT_1X2),
    "CS": ("Çifte Şans", ["1X", "12", "X2"]),
    "IY": ("İlk Yarı Sonucu", RESULT_1X2),
    "IYMS": ("İlk Yarı / Maç Sonucu", [f"{a}/{b}" for a in RESULT_1X2 for b in RESULT_1X2]),
    "AU15": ("1,5 Alt / Üst", ["Alt", "Üst"]),
    "AU25": ("2,5 Alt / Üst", ["Alt", "Üst"]),
    "AU35": ("3,5 Alt / Üst", ["Alt", "Üst"]),
    "KG": ("Karşılıklı Gol", ["Var", "Yok"]),
    "TG": ("Toplam Gol", ["0-1", "2-3", "4-5", "6+"]),
}
LIMITS = {"AU15": 1.5, "AU25": 2.5, "AU35": 3.5}


def market_label(market: str) -> str:
    return MARKETS[market][0] if market in MARKETS else "Diğer"


def _side(home: int, away: int) -> str:
    return "1" if home > away else "2" if away > home else "X"


def outcome(market: str, pick: str, result: Optional[dict]) -> str:
    """Tahminin durumu: won / lost / void (ertelendi-iptal, oran 1,00) / pending."""
    if not result:
        return "pending"
    if result.get("void"):
        return "void"
    if market == CUSTOM:
        for c in result.get("custom") or []:
            if c["pick"] == pick:
                return "won" if c["won"] else "lost"
        return "pending"
    home, away = result["ft_home"], result["ft_away"]
    total, ft = home + away, _side(home, away)
    if market in ("IY", "IYMS"):
        if result.get("ht_home") is None:
            return "pending"  # ilk yarı skoru girilmedi
        ht = _side(result["ht_home"], result["ht_away"])
        hit = pick == (ht if market == "IY" else f"{ht}/{ft}")
    elif market == "MS":
        hit = pick == ft
    elif market == "CS":
        hit = ft in pick
    elif market in LIMITS:
        hit = (total > LIMITS[market]) == (pick == "Üst")
    elif market == "KG":
        hit = (home > 0 and away > 0) == (pick == "Var")
    else:  # TG
        hit = pick == ("0-1" if total <= 1 else "2-3" if total <= 3 else "4-5" if total <= 5 else "6+")
    return "won" if hit else "lost"


def _money(x: Decimal) -> float:
    return float(x.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def summarize(rows: List[dict], stake: Optional[float]) -> dict:
    states = [r["state"] for r in rows]
    status = "lost" if "lost" in states else "pending" if "pending" in states else "void" if set(states) == {"void"} else "won"
    with localcontext() as ctx:
        ctx.prec = 100
        total = Decimal(1)      # kuponun yazıldığı andaki toplam oran
        effective = Decimal(1)  # ertelenen/iptal maçlar 1,00 sayılır
        for r in rows:
            odd = Decimal(str(r["odd"]))
            total *= odd
            effective *= Decimal(1) if r["state"] == "void" else odd
        amount = Decimal(str(stake)) if stake else None
        return {"status": status, "total_odd": _money(total), "effective_odd": _money(effective),
                "potential_win": _money(amount * total) if amount else None,  # kupon yazılırken
                "max_win": _money(amount * effective) if amount else None,    # iptaller düşülünce
                "settled": sum(s != "pending" for s in states), "won": states.count("won")}


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Pick(Strict):
    market: str = Field(max_length=10)
    pick: str = Field(min_length=1, max_length=60)

    @model_validator(mode="after")
    def known_market(self):
        if self.market != CUSTOM:
            if self.market not in MARKETS:
                raise ValueError("Bilinmeyen bahis türü.")
            if self.pick not in MARKETS[self.market][1]:
                raise ValueError(f"{market_label(self.market)} için geçersiz tahmin: {self.pick}")
        return self


class Prediction(Pick):
    odd: float = Field(allow_inf_nan=False)

    @field_validator("odd")
    @classmethod
    def check_odd(cls, v):
        v = round(v, 2)
        if not 1 <= v <= 1000:
            raise ValueError("Oran 1,00 ile 1000 arasında olmalıdır.")
        return v


class MatchIn(Strict):
    code: str = Field(pattern=r"^[0-9]{1,10}$")
    league: Optional[str] = Field(default=None, max_length=60)
    home: str = Field(min_length=1, max_length=60)
    away: str = Field(min_length=1, max_length=60)
    match_date: date
    match_time: Optional[str] = Field(default=None, pattern=r"^([01][0-9]|2[0-3]):[0-5][0-9]$")
    predictions: List[Prediction] = Field(default_factory=list, max_length=MAX_PREDICTIONS)

    @model_validator(mode="after")
    def check(self):
        if self.home.casefold() == self.away.casefold():
            raise ValueError("Ev sahibi ve deplasman takımı aynı olamaz.")
        keys = [(p.market, p.pick) for p in self.predictions]
        if len(set(keys)) != len(keys):
            raise ValueError("Aynı tahmin birden fazla kez girilemez.")
        return self

    def doc(self) -> dict:
        d = self.model_dump()
        d["match_date"] = self.match_date.isoformat()
        return d


class CustomResult(Strict):
    pick: str = Field(min_length=1, max_length=60)
    won: bool


Goals = Optional[int]


class ResultIn(Strict):
    void: bool = False
    ht_home: Goals = Field(default=None, ge=0, le=99)
    ht_away: Goals = Field(default=None, ge=0, le=99)
    ft_home: Goals = Field(default=None, ge=0, le=99)
    ft_away: Goals = Field(default=None, ge=0, le=99)
    custom: List[CustomResult] = Field(default_factory=list, max_length=MAX_PREDICTIONS)

    @model_validator(mode="after")
    def check(self):
        if self.void:
            self.ht_home = self.ht_away = self.ft_home = self.ft_away = None
            self.custom = []
            return self
        if self.ft_home is None or self.ft_away is None:
            raise ValueError("Maç sonu skorunu girin.")
        if (self.ht_home is None) != (self.ht_away is None):
            raise ValueError("İlk yarı skorunun iki tarafını da girin ya da ikisini de boş bırakın.")
        if self.ht_home is not None and (self.ht_home > self.ft_home or self.ht_away > self.ft_away):
            raise ValueError("İlk yarı golü maç sonu golünden fazla olamaz.")
        return self


class Selection(Pick):
    match_id: str = Field(max_length=64)


class IddaaCouponIn(Strict):
    name: Optional[str] = Field(default=None, max_length=80)
    stake: Optional[float] = Field(default=None, gt=0, le=1_000_000, allow_inf_nan=False)
    selections: List[Selection] = Field(min_length=1, max_length=MAX_SELECTIONS)

    @field_validator("selections")
    @classmethod
    def one_per_match(cls, v):
        if len({s.match_id for s in v}) != len(v):
            raise ValueError("Bir maçtan kupona yalnızca bir tahmin eklenebilir.")
        return v


FIELD_LABELS = {"league": "Lig", "home": "Ev sahibi", "away": "Deplasman", "match_date": "Tarih", "predictions": "Tahmin"}


def _validation_text(e: ValidationError) -> str:
    err = e.errors()[0]
    if err["type"] == "value_error":
        return err["msg"].replace("Value error, ", "")
    field = FIELD_LABELS.get(str(err["loc"][0]) if err["loc"] else "", "Satır")
    return f"{field}: geçersiz ya da çok uzun değer"


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def make_iddaa_router(db, current_user: Callable, guard) -> APIRouter:
    matches, coupons = db.iddaa_matches, db.iddaa_coupons
    router = APIRouter(prefix="/api/iddaa")

    async def own_match(match_id: str, u: dict) -> dict:
        m = await matches.find_one({"id": match_id, "user_id": u["id"]}, {"_id": 0})
        if not m:
            raise HTTPException(404, "Maç bulunamadı.")
        return m

    async def own_coupon(coupon_id: str, u: dict) -> dict:
        c = await coupons.find_one({"id": coupon_id, "user_id": u["id"]}, {"_id": 0})
        if not c:
            raise HTTPException(404, "Kupon bulunamadı.")
        return c

    async def check_code(body: MatchIn, u: dict, exclude: Optional[str] = None):
        q = {"user_id": u["id"], "code": body.code, "match_date": body.match_date.isoformat()}
        if exclude:
            q["id"] = {"$ne": exclude}
        if await matches.find_one(q, {"_id": 1}):
            raise HTTPException(400, f"Bu tarihte {body.code} kodlu bir maç zaten kayıtlı.")

    def public_match(m: dict, used: Optional[dict] = None) -> dict:
        out = {k: m.get(k) for k in ("id", "code", "league", "home", "away", "match_date", "match_time", "result")}
        out["predictions"] = [{**p, "state": outcome(p["market"], p["pick"], m.get("result"))} for p in m["predictions"]]
        info = used or {"count": 0, "custom": set()}
        out["coupon_count"] = info["count"]
        # Sonucu elle işaretlenecek tahminler: maçtakiler + kuponlarda kalmış olanlar
        out["custom_picks"] = sorted({p["pick"] for p in m["predictions"] if p["market"] == CUSTOM} | info["custom"])
        return out

    async def usage(u: dict, match_id: Optional[str] = None) -> Dict[str, dict]:
        q = {"user_id": u["id"], **({"selections.match_id": match_id} if match_id else {})}
        used: Dict[str, dict] = {}
        async for c in coupons.find(q, {"_id": 0, "selections": 1}):
            for s in c["selections"]:
                info = used.setdefault(s["match_id"], {"count": 0, "custom": set()})
                info["count"] += 1
                if s["market"] == CUSTOM:
                    info["custom"].add(s["pick"])
        return used

    async def match_view(m: dict, u: dict) -> dict:
        return public_match(m, (await usage(u, m["id"])).get(m["id"]))

    async def matches_of(user_id: str, docs: List[dict]) -> Dict[str, dict]:
        ids = list({s["match_id"] for c in docs for s in c["selections"]})
        found = await matches.find({"user_id": user_id, "id": {"$in": ids}}, {"_id": 0}).to_list(None)
        return {m["id"]: m for m in found}

    def coupon_view(c: dict, by_id: Dict[str, dict], shared: bool = False) -> dict:
        rows = []
        for s in c["selections"]:
            m = by_id.get(s["match_id"], {})
            row = {k: m.get(k) for k in ("code", "league", "home", "away", "match_date", "match_time")}
            r = m.get("result")
            row["result"] = {k: r.get(k) for k in ("void", "ht_home", "ht_away", "ft_home", "ft_away")} if r else None
            row.update(market=s["market"], market_label=market_label(s["market"]), pick=s["pick"], odd=s["odd"],
                       state=outcome(s["market"], s["pick"], r))
            if not shared:
                row["match_id"] = s["match_id"]
            rows.append(row)
        rows.sort(key=lambda r: (r["match_date"] or "", r["match_time"] or "", r["code"] or ""))
        stake = None if shared else c.get("stake")  # paylaşımda yatırılan tutar ve kazanç görünmez
        out = {"name": c["name"], "stake": stake, "created_at": c["created_at"], "selections": rows, **summarize(rows, stake)}
        # Bağlantıyı açan herkes görür: sahibi, kupon/maç id'si vb. yalnızca sahibine döner
        if not shared:
            out.update(id=c["id"], share_token=c.get("share_token"))
        return out

    async def one_view(c: dict, shared: bool = False) -> dict:
        return coupon_view(c, await matches_of(c["user_id"], [c]), shared)

    async def export(c: dict, fmt: str, result: bool, shared: bool = False) -> Response:
        view = await one_view(c, shared)
        if result and not view["settled"]:
            raise HTTPException(400, "Bu kupondaki maçların sonucu henüz girilmedi.")
        data = await asyncio.to_thread(render_iddaa, view, fmt, result)
        stem = file_stem(c["name"]) + ("_sonuc" if result else "")
        disp = f"attachment; filename={stem}.{fmt}; filename*=UTF-8''{quote(stem)}.{fmt}"
        return Response(data, media_type=EXPORT_TYPES[fmt], headers={"Content-Disposition": disp})

    # ---- Salt okunur paylaşım (giriş gerektirmez) ----
    async def find_shared(token: str) -> dict:
        c = await coupons.find_one({"share_token": token}, {"_id": 0}) if 16 <= len(token) <= 64 else None
        if not c:
            raise HTTPException(404, "Paylaşılan kupon bulunamadı ya da paylaşım kaldırıldı.")
        return c

    @router.get("/shared/{token}")
    async def get_shared(token: str):
        return await one_view(await find_shared(token), shared=True)

    @router.get("/shared/{token}/export")
    async def export_shared(token: str, format: ExportFormat = Query("pdf"), result: bool = False):
        return await export(await find_shared(token), format, result, shared=True)

    # ---- Maçlar ----
    @router.get("/matches")
    async def list_matches(u: dict = Depends(current_user)):
        docs = await matches.find({"user_id": u["id"]}, {"_id": 0}).sort(
            [("match_date", 1), ("match_time", 1), ("code", 1)]).to_list(MAX_MATCHES)
        used = await usage(u)
        return [public_match(m, used.get(m["id"])) for m in docs]

    @router.post("/matches")
    async def create_match(body: MatchIn, u: dict = Depends(current_user)):
        if await matches.count_documents({"user_id": u["id"]}) >= MAX_MATCHES:
            raise HTTPException(400, f"En fazla {MAX_MATCHES} maç saklanabilir. Eskileri silin.")
        await check_code(body, u)
        m = {"id": str(uuid.uuid4()), "user_id": u["id"], **body.doc(), "result": None, "created_at": _now()}
        await matches.insert_one(dict(m))
        return public_match(m)

    # ---- Excel ile toplu maç ----
    @router.get("/matches/import-template")
    async def import_template():
        """Boş şablon; kullanıcı verisi içermediği için giriş istemez."""
        data = await asyncio.to_thread(build_template, MARKETS)
        return Response(data, media_type=XLSX_MIME, headers={"Content-Disposition": "attachment; filename=iddaa_mac_sablonu.xlsx"})

    @router.post("/matches/import-excel")
    async def import_excel(file: UploadFile = File(...), u: dict = Depends(current_user)):
        """Geçerli satırları ekler; hatalı ve zaten kayıtlı satırları nedenleriyle döner."""
        data = await file.read(MAX_BYTES + 1)
        if len(data) > MAX_BYTES:
            raise HTTPException(400, "Dosya en fazla 5 MB olabilir.")
        try:
            rows, unknown = await asyncio.to_thread(read_rows, data, MARKETS)
        except ValueError as e:
            raise HTTPException(400, str(e))
        if not rows:
            raise HTTPException(400, "Dosyada maç satırı bulunamadı.")
        saved = await matches.find({"user_id": u["id"]}, {"_id": 0, "code": 1, "match_date": 1}).to_list(None)
        seen, room = {(m["code"], m["match_date"]) for m in saved}, MAX_MATCHES - len(saved)
        docs, errors = [], []
        for no, text, body, error in rows:
            if not error:
                try:
                    d = MatchIn(**body).doc()
                    key = (d["code"], d["match_date"])
                    if key in seen:
                        error = f"Bu tarihte {d['code']} kodlu bir maç zaten kayıtlı"
                    elif len(docs) >= room:
                        error = f"En fazla {MAX_MATCHES} maç saklanabilir"
                    else:
                        seen.add(key)
                        docs.append({"id": str(uuid.uuid4()), "user_id": u["id"], **d, "result": None, "created_at": _now()})
                except ValidationError as e:
                    error = _validation_text(e)
            if error:
                errors.append({"line": no, "text": text, "error": error})
        if docs:
            await matches.insert_many(docs)
        return {"added": len(docs), "total": len(rows), "errors": errors, "unknown_columns": unknown}

    @router.put("/matches/{match_id}")
    async def update_match(match_id: str, body: MatchIn, u: dict = Depends(current_user)):
        """Maç bilgisi ve oranlar; kayıtlı kuponların oranı değişmez."""
        await own_match(match_id, u)
        await check_code(body, u, exclude=match_id)
        await matches.update_one({"id": match_id, "user_id": u["id"]}, {"$set": body.doc()})
        return await match_view(await own_match(match_id, u), u)

    @router.delete("/matches/{match_id}")
    async def delete_match(match_id: str, u: dict = Depends(current_user)):
        await own_match(match_id, u)
        n = await coupons.count_documents({"user_id": u["id"], "selections.match_id": match_id})
        if n:
            raise HTTPException(400, f"Bu maç {n} kuponda kullanılıyor; önce o kuponları silin.")
        await matches.delete_one({"id": match_id, "user_id": u["id"]})
        return {"deleted": True}

    @router.put("/matches/{match_id}/result")
    async def set_result(match_id: str, body: ResultIn, u: dict = Depends(current_user)):
        await own_match(match_id, u)
        await matches.update_one({"id": match_id, "user_id": u["id"]}, {"$set": {"result": body.model_dump()}})
        return await match_view(await own_match(match_id, u), u)

    @router.delete("/matches/{match_id}/result")
    async def clear_result(match_id: str, u: dict = Depends(current_user)):
        await own_match(match_id, u)
        await matches.update_one({"id": match_id, "user_id": u["id"]}, {"$set": {"result": None}})
        return await match_view(await own_match(match_id, u), u)

    # ---- Kuponlar ----
    @router.get("/coupons")
    async def list_coupons(u: dict = Depends(current_user)):
        docs = await coupons.find({"user_id": u["id"]}, {"_id": 0}).sort("created_at", -1).to_list(MAX_COUPONS)
        by_id = await matches_of(u["id"], docs)
        return [coupon_view(c, by_id) for c in docs]

    @router.post("/coupons")
    async def create_coupon(body: IddaaCouponIn, u: dict = Depends(current_user)):
        await guard.check_create(u)
        if await coupons.count_documents({"user_id": u["id"]}) >= MAX_COUPONS:
            raise HTTPException(400, f"En fazla {MAX_COUPONS} kupon saklanabilir. Eskileri silin.")
        by_id = await matches_of(u["id"], [{"selections": [s.model_dump() for s in body.selections]}])
        rows = []
        for s in body.selections:
            m = by_id.get(s.match_id)
            if not m:
                raise HTTPException(404, "Maç bulunamadı.")
            title = f"{m['home']} - {m['away']}"
            if m.get("result"):
                raise HTTPException(400, f"{title} maçının sonucu girilmiş; kupona eklenemez.")
            p = next((p for p in m["predictions"] if (p["market"], p["pick"]) == (s.market, s.pick)), None)
            if not p:
                raise HTTPException(400, f"{title} maçında bu tahminin oranı kayıtlı değil.")
            rows.append({"match_id": s.match_id, "market": s.market, "pick": s.pick, "odd": p["odd"]})
        c = {"id": str(uuid.uuid4()), "user_id": u["id"],
             "name": body.name or "İddaa " + datetime.now().strftime("%d.%m.%Y %H:%M"),
             "stake": round(body.stake, 2) if body.stake else None, "selections": rows, "created_at": _now()}
        await coupons.insert_one(dict(c))
        return coupon_view(c, by_id)

    @router.delete("/coupons/{coupon_id}")
    async def delete_coupon(coupon_id: str, u: dict = Depends(current_user)):
        await own_coupon(coupon_id, u)
        await coupons.delete_one({"id": coupon_id, "user_id": u["id"]})
        return {"deleted": True}

    @router.post("/coupons/{coupon_id}/share")
    async def share_coupon(coupon_id: str, u: dict = Depends(current_user)):
        token = (await own_coupon(coupon_id, u)).get("share_token")
        if not token:
            token = secrets.token_urlsafe(24)
            await coupons.update_one({"id": coupon_id, "user_id": u["id"]}, {"$set": {"share_token": token}})
        return {"share_token": token}

    @router.delete("/coupons/{coupon_id}/share")
    async def unshare_coupon(coupon_id: str, u: dict = Depends(current_user)):
        await own_coupon(coupon_id, u)
        await coupons.update_one({"id": coupon_id, "user_id": u["id"]}, {"$unset": {"share_token": ""}})
        return {"share_token": None}

    @router.get("/coupons/{coupon_id}/export")
    async def export_coupon(coupon_id: str, format: ExportFormat = Query("pdf"), result: bool = False,
                            u: dict = Depends(current_user)):
        return await export(await own_coupon(coupon_id, u), format, result)

    return router
