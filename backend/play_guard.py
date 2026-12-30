"""Aylık limit ve mola modu. Kurallar burada, sunucuda uygulanır; arayüz yalnızca aynı durumu gösterir.

- Limit düşürme hemen, artırma ve kaldırma 7 gün sonra geçerli olur (bu sürede iptal edilebilir).
- Limit bir kez dolunca o ay sonuna kadar kupon oluşturma kapalıdır: kayıt silmek, düzenlemek ya da veriyi silmek açmaz.
- Mola erken bitirilemez, yalnızca uzatılabilir.
"""
import calendar
from datetime import datetime, timedelta
from typing import Callable, List, Optional

from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pymongo.errors import DuplicateKeyError

import plays as pl

RAISE_DELAY = timedelta(days=7)
THRESHOLDS = (50, 80, 100)
BREAKS = {"week": "1 hafta", "month": "1 ay", "quarter": "3 ay"}


def break_end(kind: str, now: datetime) -> datetime:
    """Türkiye takvimine göre 1 hafta, 1 ay ya da 3 ay sonrasının aynı saati (31 Ocak + 1 ay = 28/29 Şubat)."""
    t = now.astimezone(pl.TR)
    if kind == "week":
        return (t + timedelta(days=7)).astimezone(now.tzinfo)
    month = pl.shift_month(t.strftime("%Y-%m"), 1 if kind == "month" else 3)
    y, m = int(month[:4]), int(month[5:])
    return t.replace(year=y, month=m, day=min(t.day, calendar.monthrange(y, m)[1])).astimezone(now.tzinfo)


def change_limit(doc: dict, new_k: Optional[int], now: datetime) -> dict:
    """Yeni limit ayarının {limit_k, pending} hali. doc: süresi gelen değişikliği işlenmiş kayıt."""
    cur = doc.get("limit_k")
    if new_k is None and cur is None:
        raise ValueError("Zaten bir limitiniz yok.")
    if cur is None or (new_k is not None and new_k <= cur):
        return {"limit_k": new_k, "pending": None}
    return {"limit_k": cur, "pending": {"limit_k": new_k, "at": (now + RAISE_DELAY).isoformat()}}


def due(doc: dict, now: datetime) -> dict:
    """Süresi dolan limit değişikliği, biten mola ve geçmiş ayın kalıntıları işlenmiş hali."""
    out = {k: doc.get(k) for k in ("limit_k", "pending", "locked_month", "carry", "break_until", "break_kind")}
    p = out["pending"]
    if p and datetime.fromisoformat(p["at"]) <= now:
        out.update(limit_k=p["limit_k"], pending=None)
    month = pl.month_of(now)
    if out["locked_month"] != month:
        out["locked_month"] = None
    if (out["carry"] or {}).get("month") != month:
        out["carry"] = None
    if out["break_until"] and datetime.fromisoformat(out["break_until"]) <= now:
        out.update(break_until=None, break_kind=None)
    return out


def level_of(spent_k: int, limit_k: Optional[int]) -> int:
    return max([t for t in THRESHOLDS if limit_k and spent_k * 100 >= limit_k * t], default=0)


def when(iso: str) -> str:
    return datetime.fromisoformat(iso).astimezone(pl.TR).strftime("%d.%m.%Y %H:%M")


def month_end(month: str) -> str:
    y, m = int(month[:4]), int(month[5:])
    return f"{calendar.monthrange(y, m)[1]:02d}.{month[5:]}.{month[:4]}"


def notices(items: List[tuple], now: datetime) -> List[dict]:
    """Bilgi notları. items: (kayıt, çekiliş ya da None, public_play) listesi."""
    out, month = [], pl.month_of(now)
    spent = {}
    for d, _, _ in items:
        spent[d["date"][:7]] = spent.get(d["date"][:7], 0) + pl.kurus(d["paid"])
    # 1) Aylık harcama önceki 3 ayın ortalamasının %50 üstünde (en az 3 aylık geçmiş varsa)
    before = [spent.get(pl.shift_month(month, -i), 0) for i in (1, 2, 3)]
    if spent and min(spent) <= pl.shift_month(month, -3) and sum(before) and spent.get(month, 0) * 3 > sum(before) * 1.5:
        avg = f"{sum(before) / 300:,.2f}".replace(",", " ").replace(".", ",").replace(" ", ".")
        out.append({"kind": "month_high", "text": "Bu ayki harcamanız, önceki 3 ayın ortalamasının üzerinde "
                                                  f"(ortalama {avg} TL). Dilerseniz aylık limitinizi gözden geçirebilir ya da mola verebilirsiniz."})
    # 2) Kayıptan sonraki 24 saat içinde her zamankinden yüksek harcama. Birlikte girilen kayıtlar tek giriş sayılır.
    entries = {}
    for d, _, _ in items:
        if d["kind"] == "import":  # geçmiş kuponların toplu girilmesi yeni bir harcama davranışı değildir
            continue
        e = entries.setdefault(d["created_at"], {"k": 0, "date": d["date"]})
        e["k"] += pl.kurus(d["paid"])
        e["date"] = max(e["date"], d["date"])
    losses = []
    for d, draw, p in items:
        if p["net"] is None or p["net"] >= 0:
            continue
        known = datetime.fromisoformat(draw["created_at"] if draw and not pl.is_override(d) else d.get("won_at") or d["created_at"])
        # Eski bir kaydın bugün girilmesi yeni bir kayıp değildir
        if pl.today_tr(known) - datetime.fromisoformat(d["date"]).date() <= timedelta(days=3):
            losses.append((known, d["date"], d["created_at"]))
    for at in sorted(entries)[3:]:  # "her zamanki" için en az 3 önceki giriş gerekir
        t, e = datetime.fromisoformat(at), entries[at]
        if not timedelta(0) <= now - t <= timedelta(hours=24):
            continue
        prev = [x["k"] for a, x in entries.items() if a < at]
        if e["k"] * len(prev) > sum(prev) and any(
                timedelta(0) <= t - known <= timedelta(hours=24) and made != at and day <= e["date"] for known, day, made in losses):
            out.append({"kind": "after_loss", "text": "Son 24 saat içinde her zamankinden yüksek bir harcama girdiniz. "
                                                      "Karar vermeden önce biraz ara vermek iyi gelebilir."})
            break
    return out


def make_optional(current_user: Callable) -> Callable:
    """Giriş gerektirmeyen uçta, geçerli oturum varsa kullanıcıyı verir."""
    bearer = HTTPBearer(auto_error=False)

    async def optional_user(cred: Optional[HTTPAuthorizationCredentials] = Depends(bearer)) -> Optional[dict]:
        if not cred:
            return None
        try:
            return await current_user(cred)
        except HTTPException:
            return None
    return optional_user


class PlayGuard:
    def __init__(self, db):
        self.db, self.col = db, db.play_limits

    async def _change(self, user_id: str, fn: Callable[[dict, datetime], dict]) -> dict:
        """Kaydı okur, fn ile değiştirir, araya başka istek girdiyse baştan dener."""
        for _ in range(5):
            now = pl.now_utc()
            doc = await self.col.find_one({"_id": user_id}) or {}
            new = {**due(doc, now), **fn(due(doc, now), now)}
            if doc and all(doc.get(k) == v for k, v in new.items()):
                return new
            body = {**new, "user_id": user_id, "rev": doc.get("rev", 0) + 1}
            if doc:
                if (await self.col.replace_one({"_id": user_id, "rev": doc["rev"]}, {"_id": user_id, **body})).matched_count:
                    return new
            elif not any(new.values()):
                return new  # limit ya da mola hiç kullanılmadıysa kayıt açılmaz
            else:
                try:
                    await self.col.insert_one({"_id": user_id, **body})
                    return new
                except DuplicateKeyError:
                    pass
        raise HTTPException(409, "Ayar şu anda değiştirilemedi. Lütfen tekrar deneyin.")

    async def month_spent(self, user_id: str, month: str) -> int:
        q = {"user_id": user_id, "date": {"$gte": month, "$lt": month + "~"}}
        return sum([pl.kurus(p["paid"]) async for p in self.db.plays.find(q, {"_id": 0, "paid": 1})])

    async def state(self, user_id: str) -> dict:
        """Güncel durum; limit dolduysa ay kilidini yazar. Harcamayı değiştiren her işlemden önce ve sonra çağrılır."""
        month = pl.month_of()
        spent = await self.month_spent(user_id, month)

        def lock(d, now):
            total = spent + (d["carry"] or {}).get("k", 0)
            return {"locked_month": month} if d["limit_k"] is not None and total >= d["limit_k"] else {}
        s = await self._change(user_id, lock)
        return {**s, "month": month, "spent_k": spent + (s["carry"] or {}).get("k", 0)}

    async def set_limit(self, user_id: str, limit: Optional[float]):
        await self.state(user_id)
        try:
            await self._change(user_id, lambda d, now: change_limit(d, None if limit is None else pl.kurus(limit), now))
        except ValueError as e:
            raise HTTPException(400, str(e))

    async def cancel_pending(self, user_id: str):
        def cancel(d, now):
            if not d["pending"]:
                raise HTTPException(400, "Bekleyen bir limit değişikliği yok.")
            return {"pending": None}
        await self._change(user_id, cancel)

    async def start_break(self, user_id: str, kind: str):
        def start(d, now):
            end = break_end(kind, now)
            if d["break_until"] and end <= datetime.fromisoformat(d["break_until"]):
                raise HTTPException(409, f"Molanız {when(d['break_until'])} tarihine kadar sürüyor. Yalnızca daha uzun bir mola seçebilirsiniz.")
            return {"break_until": end.isoformat(), "break_kind": kind}
        await self._change(user_id, start)

    async def keep_spent(self, user_id: str):
        """Bütün veri silinmeden önce: limiti olanın bu ayki toplamı (yalnızca tutar) ay sonuna kadar hesapta kalır."""
        s = await self.state(user_id)
        if s["limit_k"] is not None and s["spent_k"]:
            await self._change(user_id, lambda d, now: {"carry": {"month": s["month"], "k": s["spent_k"]}})

    @staticmethod
    def break_text(s: dict) -> Optional[str]:
        return f"Mola modundasınız. {when(s['break_until'])} tarihine kadar" if s["break_until"] else None

    @classmethod
    def create_block(cls, s: dict) -> Optional[str]:
        if s["break_until"]:
            return cls.break_text(s) + " kupon oluşturma ve optimize etme kapalı."
        if s["locked_month"]:
            return f"Aylık limitiniz doldu. Yeni kupon oluşturma {month_end(s['locked_month'])} gün sonuna kadar kapalı."
        return None

    @classmethod
    def ids_block(cls, s: dict) -> Optional[str]:
        return cls.break_text(s) + " ID üretme kapalı." if s["break_until"] else None

    async def check_create(self, user: Optional[dict]):
        if user and (text := self.create_block(await self.state(user["id"]))):
            raise HTTPException(403, text)

    async def check_ids(self, user: Optional[dict]):
        if user and (text := self.ids_block(await self.state(user["id"]))):
            raise HTTPException(403, text)
