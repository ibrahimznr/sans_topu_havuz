"""Harcama Günlüğüm: oynanan kuponlar ve elle girilen harcama/kazanç. Her uç giriş ister ve yalnızca hesabın kendi kayıtlarını görür."""
import asyncio
import io
import uuid
from datetime import date
from typing import Callable, List, Literal, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from fastapi.responses import StreamingResponse
from openpyxl import Workbook
from openpyxl.styles import Font
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from pymongo.errors import BulkWriteError, DuplicateKeyError

import plays as pl
import plays_import as imp
from play_guard import BREAKS, PlayGuard, level_of, notices
from plays import MAX_AMOUNT, check_day
from prize_odds import TOTAL_FIVES, three_plus_count
from scan_queue import ScanQueue
from site_common import get_settings

MAX_PLAYS = 20_000
SCANS_PER_MINUTE = 30   # kullanıcı başına, toplu içe aktarmada
MAX_BATCH = 10          # aynı anda işaretlenen kupon
XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
Game = Literal["sanstopu", "superloto", "sayisal", "onnumara", "millipiyango", "kazikazan", "iddaa", "diger"]
Scope = Literal["month", "year", "all"]


def check_amount(v):
    if v is None:
        return v
    if not 0 <= v <= MAX_AMOUNT:
        raise ValueError("Tutar 0 ile 100.000.000 TL arasında olmalıdır.")
    return pl.tl(pl.kurus(v))


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class PlayItem(Strict):
    coupon_id: str = Field(max_length=64)
    paid: Optional[float] = None  # boşsa kolon sayısı x güncel kolon ücreti

    _paid = field_validator("paid")(check_amount)


class PlayCouponsIn(Strict):
    items: List[PlayItem] = Field(min_length=1, max_length=MAX_BATCH)
    date: str
    group: bool = False
    group_name: Optional[str] = Field(default=None, max_length=80)

    _date = field_validator("date")(check_day)

    @model_validator(mode="after")
    def distinct(self):
        if len({i.coupon_id for i in self.items}) != len(self.items):
            raise ValueError("Aynı kupon iki kez seçilemez.")
        return self


class ManualIn(Strict):
    game: Game
    game_name: Optional[str] = Field(default=None, max_length=40)
    name: Optional[str] = Field(default=None, max_length=80)
    date: str
    column_count: Optional[int] = Field(default=None, ge=1, le=10_000)
    paid: float
    won: Optional[float] = None  # boş: henüz belli değil

    _date = field_validator("date")(check_day)
    _amounts = field_validator("paid", "won")(check_amount)

    @model_validator(mode="after")
    def not_empty(self):
        self.name, self.game_name = (self.name or "").strip() or None, (self.game_name or "").strip() or None
        if not self.paid and not self.won:
            raise ValueError("Harcama ya da kazanç tutarı girin.")
        if self.game != "diger":
            self.game_name = None
        elif not self.game_name:
            raise ValueError("Oyunun adını yazın.")
        return self


class CouponPlayEdit(Strict):
    date: str
    paid: float
    won: Optional[float] = None  # Şans Topu'nda boş: kayıtlı çekilişten hesaplanır

    _date = field_validator("date")(check_day)
    _amounts = field_validator("paid", "won")(check_amount)


class LimitIn(Strict):
    limit: Optional[float]  # None: limiti kaldır

    @field_validator("limit")
    @classmethod
    def check(cls, v):
        if v is not None and not 1 <= v <= MAX_AMOUNT:
            raise ValueError("Limit en az 1 TL olmalıdır.")
        return check_amount(v)


class BreakIn(Strict):
    kind: Literal["week", "month", "quarter"]


class ImportText(Strict):
    text: str = Field(max_length=2_000_000)


class ImportRow(Strict):
    """Önizleme tablosundaki satır: hücreler yazıldığı gibi metindir, sunucu her seferinde yeniden okur."""
    date: str = Field(default="", max_length=10_000)
    game: str = Field(default="", max_length=20)
    game_name: str = Field(default="", max_length=10_000)
    paid: str = Field(default="", max_length=10_000)
    coupon_no: str = Field(default="", max_length=10_000)
    column_count: str = Field(default="", max_length=10_000)
    won: str = Field(default="", max_length=10_000)
    columns: str = Field(default="", max_length=10_000)
    name: str = Field(default="", max_length=80)
    unsure: List[str] = Field(default=[], max_length=10)          # kullanıcının henüz onaylamadığı alanlar
    decision: Optional[Literal["add", "skip"]] = None             # olası tekrar için kullanıcının kararı


class ImportIn(Strict):
    rows: List[ImportRow] = Field(min_length=1, max_length=imp.MAX_ROWS)


class FivesIn(Strict):
    fives: List[List[int]] = Field(min_length=1, max_length=MAX_BATCH * 20)

    @field_validator("fives")
    @classmethod
    def check(cls, fives):
        if any(len(f) != 5 or len(set(f)) != 5 or min(f) < 1 or max(f) > 34 for f in fives):
            raise ValueError("Her kolonda 1-34 arasında 5 farklı ana sayı olmalıdır.")
        return fives


async def ensure_play_indexes(db):
    await db.plays.create_index([("user_id", 1), ("coupon_no", 1)], unique=True, partialFilterExpression={"coupon_no": {"$type": "string"}})
    await db.plays.create_index([("user_id", 1), ("date", -1)])
    # Aynı kupon iki kez harcama yazılamaz
    await db.plays.create_index("coupon_id", unique=True, partialFilterExpression={"coupon_id": {"$type": "string"}})


def append_text_safe(ws, row):
    """Kullanıcının yazdığı metin '=' ile başlasa da Excel'de formül olarak çalışmaz."""
    ws.append(row)
    for c in ws[ws.max_row]:
        if isinstance(c.value, str):
            c.data_type = "s"


def add_records_sheet(wb: Workbook, rows: List[dict]):
    ws = wb.create_sheet("Kayıtlar")
    ws.append(["Tarih", "Oyun", "Kayıt", "Grup", "Kolon", "Kolon ücreti (TL)", "Harcanan (TL)", "Kazanılan (TL)",
               "Net (TL)", "Durum", "İsabetler", "Kupon no"])
    for c in ws[1]:
        c.font = Font(bold=True)
    for r in rows:
        hits = ", ".join(f"{h['count']} x {h['tier'].replace('+0', '')}" for h in r["hits"])
        append_text_safe(ws, [date.fromisoformat(r["date"]), r["game_label"], r["name"] or "", r["group_name"] or "",
                              r["column_count"], r["column_price"], r["paid"], r["won"], r["net"], r["state_label"], hits, r["coupon_no"] or ""])
        ws.cell(ws.max_row, 1).number_format = "DD.MM.YYYY"
        for col in (6, 7, 8, 9):
            ws.cell(ws.max_row, col).number_format = "#,##0.00"
    for col, w in zip("ABCDEFGHIJKL", (12, 20, 30, 20, 8, 16, 16, 16, 14, 26, 24, 20)):
        ws.column_dimensions[col].width = w
    ws.freeze_panes = "A2"


def workbook_bytes(wb: Workbook) -> io.BytesIO:
    out = io.BytesIO()
    wb.save(out)
    out.seek(0)
    return out


def make_plays_router(db, current_user: Callable, guard: PlayGuard, scanner: ScanQueue) -> APIRouter:
    col, coupons = db.plays, db.coupons
    router = APIRouter(prefix="/api/plays")

    async def with_draws(docs: List[dict]) -> List[tuple]:
        """(kayıt, çekilişi, sonuçlanmış hali); aynı tarihte birden çok çekiliş varsa son girilen geçerlidir."""
        draws = {}
        for game, source in (("sanstopu", db.draws), ("superloto", db.superloto_draws)):
            days = list({d["date"] for d in docs if d["game"] == game and pl.is_auto(d)})
            if days:
                async for x in source.find({"draw_date": {"$in": days}}, {"_id": 0}).sort("created_at", 1):
                    draws[game, x["draw_date"]] = x
        pairs = [(d, draws.get((d["game"], d["date"])) if pl.is_auto(d) else None) for d in docs]
        return [(d, x, pl.public_play(d, x)) for d, x in pairs]

    async def resolve(docs: List[dict]) -> List[dict]:
        return [p for _, _, p in await with_draws(docs)]

    async def status_of(user_id: str) -> dict:
        s = await guard.state(user_id)
        since = pl.shift_month(s["month"], -3)
        docs = await col.find({"user_id": user_id}, {"_id": 0}).sort("date", -1).to_list(MAX_PLAYS)
        # Uyarılar için son aylar yeterli; ilk kaydın eski olduğunu bilmek için en eski kayıt da eklenir
        recent = [d for d in docs if d["date"] >= since] + [d for d in docs[-1:] if d["date"] < since]
        limit_k, pending = s["limit_k"], s["pending"]
        return {
            "limit": None if limit_k is None else pl.tl(limit_k), "spent": pl.tl(s["spent_k"]), "month": s["month"],
            "percent": None if limit_k is None else round(100 * s["spent_k"] / limit_k, 1),
            "level": level_of(s["spent_k"], limit_k), "locked": bool(s["locked_month"]),
            "includes_deleted": bool(s["carry"]),
            "pending": pending and {"limit": None if pending["limit_k"] is None else pl.tl(pending["limit_k"]), "at": pending["at"]},
            "break": s["break_until"] and {"until": s["break_until"], "label": BREAKS[s["break_kind"]]},
            "create_block": guard.create_block(s), "ids_block": guard.ids_block(s),
            "notices": notices(await with_draws(recent), pl.now_utc()),
        }

    async def load(user_id: str, flt: Optional[dict] = None) -> List[dict]:
        docs = await col.find({**(flt or {}), "user_id": user_id}, {"_id": 0}) \
            .sort([("date", -1), ("created_at", -1), ("name", 1)]).to_list(MAX_PLAYS)
        return await resolve(docs)

    def list_filter(scope: str, year: Optional[int], month: Optional[int], game: Optional[str]) -> dict:
        now, flt = pl.today_tr(), {}
        prefix = {"all": "", "year": f"{year or now.year:04d}-",
                  "month": f"{year or now.year:04d}-{month or now.month:02d}-"}[scope]
        if prefix:
            flt["date"] = {"$gte": prefix, "$lt": prefix + "~"}
        if game:
            flt["game"] = game
        return flt

    async def own(play_id: str, user_id: str) -> dict:
        d = await col.find_one({"id": play_id, "user_id": user_id}, {"_id": 0})
        if not d:
            raise HTTPException(404, "Kayıt bulunamadı.")
        return d

    async def room(user_id: str, n: int):
        if await col.count_documents({"user_id": user_id}) + n > MAX_PLAYS:
            raise HTTPException(400, "Günlükte en fazla 20.000 kayıt saklanabilir.")

    @router.get("")
    async def list_plays(scope: Scope = "month", year: Optional[int] = Query(None, ge=2000, le=2200),
                         month: Optional[int] = Query(None, ge=1, le=12), game: Optional[Game] = None,
                         u: dict = Depends(current_user)):
        return await load(u["id"], list_filter(scope, year, month, game))

    @router.get("/summary")
    async def get_summary(year: Optional[int] = Query(None, ge=2000, le=2200), month: Optional[int] = Query(None, ge=1, le=12),
                          u: dict = Depends(current_user)):
        now = pl.today_tr()
        return pl.summary(await load(u["id"]), f"{year or now.year:04d}-{month or now.month:02d}")

    @router.get("/export-excel")
    async def export_excel(scope: Scope = "month", year: Optional[int] = Query(None, ge=2000, le=2200),
                           month: Optional[int] = Query(None, ge=1, le=12), game: Optional[Game] = None,
                           u: dict = Depends(current_user)):
        rows = await load(u["id"], list_filter(scope, year, month, game))

        def build():
            wb = Workbook()
            wb.remove(wb.active)
            add_records_sheet(wb, rows)
            return workbook_bytes(wb)
        return StreamingResponse(await asyncio.to_thread(build), media_type=XLSX_MIME,
                                 headers={"Content-Disposition": "attachment; filename=harcama_gunlugum.xlsx"})

    @router.get("/export-all")
    async def export_all(u: dict = Depends(current_user)):
        """Kullanıcının bütün harcama verisi: kayıtlar, oynanan kolonlar, limit ve mola ayarı."""
        docs = await col.find({"user_id": u["id"]}, {"_id": 0}).sort([("date", -1), ("created_at", -1)]).to_list(MAX_PLAYS)
        rows, s = await resolve(docs), await guard.state(u["id"])

        def build():
            wb = Workbook()
            wb.remove(wb.active)
            add_records_sheet(wb, rows)
            ws = wb.create_sheet("Kolonlar")
            ws.append(["Tarih", "Oyun", "Kupon", "Kolon", "Sayılar", "Artı top"])
            for d in docs:
                for n, c in enumerate(d.get("columns") or [], 1):
                    append_text_safe(ws, [d["date"], pl.GAME_LABELS[d["game"]], d["name"], n,
                                          ", ".join(map(str, c["main_numbers"])), c.get("bonus_number")])
            ws = wb.create_sheet("Limit ve mola")
            pending = s["pending"]
            for row in (["Aylık limit (TL)", "Yok" if s["limit_k"] is None else pl.tl(s["limit_k"])],
                        ["Bekleyen limit (TL)", "Yok" if not pending else "Kaldırma" if pending["limit_k"] is None else pl.tl(pending["limit_k"])],
                        ["Bekleyen değişikliğin tarihi", pending["at"] if pending else ""],
                        ["Bu ay limite sayılan harcama (TL)", pl.tl(s["spent_k"])],
                        ["Mola bitişi", s["break_until"] or "Yok"]):
                append_text_safe(ws, row)
            return workbook_bytes(wb)
        return StreamingResponse(await asyncio.to_thread(build), media_type=XLSX_MIME,
                                 headers={"Content-Disposition": "attachment; filename=harcama_verilerim.xlsx"})

    # ---- Limit ve mola ----
    @router.get("/status")
    async def get_status(u: dict = Depends(current_user)):
        return await status_of(u["id"])

    @router.put("/limit")
    async def set_limit(body: LimitIn, u: dict = Depends(current_user)):
        await guard.set_limit(u["id"], body.limit)
        return await status_of(u["id"])

    @router.delete("/limit/pending")
    async def cancel_limit_change(u: dict = Depends(current_user)):
        await guard.cancel_pending(u["id"])
        return await status_of(u["id"])

    @router.post("/break")
    async def start_break(body: BreakIn, u: dict = Depends(current_user)):
        await guard.start_break(u["id"], body.kind)
        return await status_of(u["id"])

    @router.post("/three-plus")
    def three_plus(body: FivesIn, u: dict = Depends(current_user)):
        """Grup karnesi: gruptaki bütün kolonların birlikte 3+ ana sayı ihtimali."""
        count = three_plus_count(body.fives)
        return {"count": count, "total": TOTAL_FIVES, "p3": count / TOTAL_FIVES}

    # ---- Oynandı işareti ----
    @router.post("/coupons")
    async def play_coupons(body: PlayCouponsIn, u: dict = Depends(current_user)):
        ids = [i.coupon_id for i in body.items]
        found = {c["id"]: c async for c in coupons.find({"id": {"$in": ids}, "user_id": u["id"]}, {"_id": 0})}
        if len(found) != len(ids):
            raise HTTPException(404, "Kupon bulunamadı.")
        games = {c.get("game") or "sanstopu" for c in found.values()}
        if len(games) > 1:
            raise HTTPException(400, "Birlikte işaretlenen kuponlar aynı oyuna ait olmalıdır.")
        game = games.pop()
        if game != "sanstopu" and any(i.paid is None for i in body.items):
            raise HTTPException(400, "Ödenen tutarı girin.")
        await room(u["id"], len(ids))
        price = float((await get_settings(db))["sanstopu_column_price"])
        group_id = str(uuid.uuid4()) if body.group and len(ids) > 1 else None
        now = pl.now_utc().isoformat()
        locked, docs = [], []
        try:
            for i in body.items:
                # Önce kilit: kolonlar bu andan sonra değişemez, kayda kilitlenen hali yazılır
                c = await coupons.find_one_and_update({"id": i.coupon_id, "user_id": u["id"], "status": {"$ne": "oynandi"}},
                                                      {"$set": {"status": "oynandi"}}, projection={"_id": 0})
                if not c:
                    raise HTTPException(409, f"“{found[i.coupon_id]['name']}” zaten oynandı olarak işaretli.")
                locked.append(c["id"])
                n = len(c["columns"])
                paid = pl.tl(pl.kurus(n * price)) if i.paid is None else i.paid
                docs.append({"id": str(uuid.uuid4()), "user_id": u["id"], "kind": "coupon", "game": game, "name": c["name"],
                             "coupon_id": c["id"], "columns": c["columns"], "column_count": n,
                             "column_price": price if game == "sanstopu" else pl.tl(pl.kurus(paid / n)),
                             "paid": paid, "won": None, "date": body.date, "group_id": group_id,
                             "group_name": ((body.group_name or "").strip() or f"{date.fromisoformat(body.date):%d.%m.%Y} grubu") if group_id else None,
                             "created_at": now, "updated_at": now})
            await col.insert_many([dict(d) for d in docs])
        except BaseException as e:
            await col.delete_many({"id": {"$in": [d["id"] for d in docs]}})
            await coupons.update_many({"id": {"$in": locked}, "user_id": u["id"]}, {"$set": {"status": "taslak"}})
            if isinstance(e, DuplicateKeyError):
                raise HTTPException(409, "Bu kupon için zaten harcama kaydı var.")
            raise
        await guard.state(u["id"])
        return await resolve(docs)

    # ---- Elle kayıt ----
    @router.post("")
    async def add_manual(body: ManualIn, u: dict = Depends(current_user)):
        await room(u["id"], 1)
        now = pl.now_utc().isoformat()
        d = {"id": str(uuid.uuid4()), "user_id": u["id"], "kind": "manual", **body.model_dump(),
             "won_at": now if body.won is not None else None, "created_at": now, "updated_at": now}
        await col.insert_one(dict(d))
        await guard.state(u["id"])
        return (await resolve([d]))[0]

    # ---- Toplu içe aktarma (limit ve mola bunu kapatmaz: oynanmış kupon kayıt dışı kalmaz) ----
    import_lock = asyncio.Lock()

    async def read_import(fn, *args) -> dict:
        try:
            return await asyncio.to_thread(fn, *args)
        except ValueError as e:
            raise HTTPException(400, str(e))

    async def judge(user_id: str, rows: List[ImportRow]) -> List[dict]:
        fields = {"_id": 0, "date": 1, "game": 1, "game_name": 1, "paid": 1, "columns": 1, "coupon_no": 1}
        existing = await col.find({"user_id": user_id}, fields).to_list(MAX_PLAYS)
        return await asyncio.to_thread(imp.judge, [r.model_dump() for r in rows], existing)

    def import_doc(user_id: str, row: ImportRow, doc: dict, import_id: str, now: str) -> dict:
        n = doc["column_count"]
        return {"id": str(uuid.uuid4()), "user_id": user_id, "kind": "import", "name": row.name.strip() or None, **doc,
                "column_price": pl.tl(pl.kurus(doc["paid"] / n)) if n else None, "won_at": now if doc["won"] is not None else None,
                "import_id": import_id, "imported_at": now, "created_at": now, "updated_at": now}

    async def last_import(user_id: str) -> Optional[dict]:
        d = await col.find_one({"user_id": user_id, "import_id": {"$type": "string"}}, {"_id": 0, "import_id": 1, "imported_at": 1},
                               sort=[("imported_at", -1)])
        if not d:
            return None
        paid = [pl.kurus(x["paid"]) async for x in col.find({"user_id": user_id, "import_id": d["import_id"]}, {"_id": 0, "paid": 1})]
        return {"id": d["import_id"], "at": d["imported_at"], "records": len(paid), "spent": pl.tl(sum(paid))}

    @router.get("/import/template")
    def import_template(u: dict = Depends(current_user)):
        return StreamingResponse(io.BytesIO(imp.build_template()), media_type=XLSX_MIME,
                                 headers={"Content-Disposition": "attachment; filename=harcama_sablonu.xlsx"})

    @router.post("/import/file")
    async def import_file(file: UploadFile = File(...), u: dict = Depends(current_user)):
        """CSV ya da Excel'i okur, hiçbir şey kaydetmez."""
        data = await file.read(imp.MAX_BYTES + 1)
        if len(data) > imp.MAX_BYTES:
            raise HTTPException(400, "Dosya en fazla 5 MB olabilir.")
        return await read_import(imp.read_file, data, file.filename or "")

    @router.post("/import/text")
    async def import_text(body: ImportText, u: dict = Depends(current_user)):
        return await read_import(imp.read_text, body.text)

    @router.post("/import/scan")
    async def import_scan(file: UploadFile = File(...), u: dict = Depends(current_user)):
        """Tek bir kupon dosyası (PDF / PNG / JPG) → tek satır. Dosya saklanmaz."""
        return imp.from_scan(await scanner.run(file, f"plays:{u['id']}", SCANS_PER_MINUTE, details=True))

    @router.post("/import/check")
    async def import_check(body: ImportIn, u: dict = Depends(current_user)):
        """Önizleme: satırların durumu ve eklenecek satırların toplamı. Hiçbir şey kaydetmez."""
        found = await judge(u["id"], body.rows)
        now = pl.now_utc().isoformat()
        known = [(r, import_doc(u["id"], row, r["doc"], "", now)) for r, row in zip(found, body.rows) if r["doc"]]
        shown = await resolve([d for _, d in known])
        for (r, _), p in zip(known, shown):
            r.update({k: p[k] for k in ("won", "net", "state", "state_label")})
        ready = [p for (r, _), p in zip(known, shown) if r["status"] == "ready"]
        return {"rows": [{k: v for k, v in r.items() if k != "doc"} for r in found], "totals": pl.totals(ready)}

    @router.post("/import")
    async def import_save(body: ImportIn, u: dict = Depends(current_user)):
        """Hazır satırları ekler. Hatalı, onay bekleyen ve tekrar olan satırlar eklenmez, diğerlerini de engellemez."""
        async with import_lock:  # çift tıklama aynı satırları iki kez eklemesin
            found = await judge(u["id"], body.rows)
            import_id, now = str(uuid.uuid4()), pl.now_utc().isoformat()
            ready = [(i, import_doc(u["id"], row, r["doc"], import_id, now))
                     for i, (r, row) in enumerate(zip(found, body.rows)) if r["status"] == "ready"]
            if ready:
                await room(u["id"], len(ready))
                try:
                    await col.insert_many([dict(d) for _, d in ready], ordered=False)
                except BulkWriteError as e:
                    errors = e.details["writeErrors"]
                    if any(x["code"] != 11000 for x in errors) or e.details.get("writeConcernErrors"):
                        await col.delete_many({"user_id": u["id"], "import_id": import_id})
                        raise
                    for x in errors:  # aynı kupon no başka bir istekle az önce eklendi
                        found[ready[x["index"]][0]].update(status="skip", note="Bu kupon no günlükte kayıtlı.")
        await guard.state(u["id"])
        states = [r["status"] for r in found]
        return {"added": states.count("ready"), "skipped": states.count("skip"),
                "statuses": ["added" if x == "ready" else x for x in states], "last": await last_import(u["id"])}

    @router.get("/import/last")
    async def get_last_import(u: dict = Depends(current_user)):
        return await last_import(u["id"])

    @router.delete("/import/{import_id}")
    async def undo_import(import_id: str, u: dict = Depends(current_user)):
        """Yalnızca son aktarma geri alınır; daha önceki aktarmalara ve elle girilen kayıtlara dokunulmaz."""
        async with import_lock:
            last = await last_import(u["id"])
            if not last or last["id"] != import_id:
                raise HTTPException(409, "Bu aktarma artık son aktarma değil. Sayfayı yenileyin.")
            await guard.state(u["id"])
            res = await col.delete_many({"user_id": u["id"], "import_id": import_id})
        return {"deleted": res.deleted_count, "last": await last_import(u["id"])}

    @router.put("/{play_id}")
    async def edit_play(play_id: str, body: dict, u: dict = Depends(current_user)):
        d = await own(play_id, u["id"])
        model = ManualIn if d["kind"] == "manual" else CouponPlayEdit
        try:
            new = model.model_validate(body)
        except ValueError as e:
            raise HTTPException(422, [{"msg": x["msg"], "loc": list(x["loc"])} for x in e.errors()])
        upd = {**new.model_dump(), "updated_at": pl.now_utc().isoformat()}
        if new.won != d.get("won"):
            upd["won_at"] = upd["updated_at"] if new.won is not None else None
        await guard.state(u["id"])  # limit dolduysa kilit, tutar düşürülmeden önce yazılır
        res = await col.find_one_and_update({"id": play_id, "user_id": u["id"]}, {"$set": upd},
                                            projection={"_id": 0}, return_document=True)
        if not res:
            raise HTTPException(404, "Kayıt bulunamadı.")
        await guard.state(u["id"])
        return (await resolve([res]))[0]

    async def unlock(user_id: str, coupon_ids: List[str]):
        if coupon_ids:
            await coupons.update_many({"id": {"$in": coupon_ids}, "user_id": user_id}, {"$set": {"status": "taslak"}})

    @router.delete("")
    async def delete_all(confirm: bool = False, u: dict = Depends(current_user)):
        """Bütün harcama kayıtlarını siler. Limit, bekleyen artış, ay kilidi ve mola yerinde kalır."""
        if not confirm:
            raise HTTPException(400, "Silme işlemi onaylanmadı.")
        await guard.keep_spent(u["id"])
        ids = [d["coupon_id"] async for d in col.find({"user_id": u["id"], "kind": "coupon"}, {"_id": 0, "coupon_id": 1})]
        res = await col.delete_many({"user_id": u["id"]})
        await unlock(u["id"], ids)
        return {"deleted": res.deleted_count}

    @router.delete("/{play_id}")
    async def delete_play(play_id: str, u: dict = Depends(current_user)):
        """Kaydı siler; kupon kaydıysa oynandı işareti kalkar ve kupon yeniden taslak olur."""
        d = await own(play_id, u["id"])
        await guard.state(u["id"])
        await col.delete_one({"id": play_id, "user_id": u["id"]})
        await unlock(u["id"], [d["coupon_id"]] if d.get("coupon_id") else [])
        return {"deleted": True}

    return router
