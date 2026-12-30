"""Harcama günlüğünün saf hesapları: Türkiye saati, çekiliş sonucu, aylık özet. Veritabanına dokunmaz.

Şans Topu kuponunda kullanıcı kazancı elle yazdıysa o tutar geçerlidir. Yazmadıysa kazanç saklanmaz; her okumada kayıtlı çekilişten yeniden hesaplanır. Bu yüzden aynı çekiliş
yeniden kaydedilse de kazanç iki kez sayılmaz, ikramiye tutarı sonradan girilince ya da düzeltilince kendiliğinden güncellenir.
"""
from collections import Counter
from datetime import date, datetime, timedelta, timezone
from decimal import ROUND_HALF_UP, Decimal
from typing import Dict, Iterable, List, Optional
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

try:
    TR = ZoneInfo("Europe/Istanbul")
except ZoneInfoNotFoundError:  # Windows'ta saat dilimi verisi yok; Türkiye 2016'dan beri sürekli UTC+3
    TR = timezone(timedelta(hours=3))

PRIZE_KEYS = ("5+1", "5+0", "4+1", "4+0", "3+1", "3+0", "2+1", "1+1", "0+1")
GAME_LABELS = {"sanstopu": "Şans Topu", "superloto": "Süper Loto", "sayisal": "Çılgın Sayısal Loto",
               "onnumara": "On Numara", "millipiyango": "Milli Piyango", "kazikazan": "Kazı Kazan",
               "iddaa": "İddaa", "diger": "Diğer"}
# Kaydın sonucu: yalnızca "kesin" olanın net tutarı kesinleşmiştir
WAIT_DRAW, WAIT_PRIZE, WAIT_USER, SETTLED = "cekilis_bekleniyor", "tutar_bekleniyor", "kazanc_girilmedi", "kesin"
STATE_LABELS = {WAIT_DRAW: "Çekiliş bekleniyor", WAIT_PRIZE: "İkramiye tutarı bekleniyor",
                WAIT_USER: "Kazanç girilmedi", SETTLED: "Kesinleşti"}


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def today_tr(now: Optional[datetime] = None) -> date:
    return (now or now_utc()).astimezone(TR).date()


def month_of(now: Optional[datetime] = None) -> str:
    return today_tr(now).strftime("%Y-%m")


def shift_month(month: str, by: int) -> str:
    n = int(month[:4]) * 12 + int(month[5:7]) - 1 + by
    return f"{n // 12:04d}-{n % 12 + 1:02d}"


def kurus(tl) -> int:
    return int((Decimal(str(tl)) * 100).quantize(Decimal(1), ROUND_HALF_UP))


def tl(k: int) -> float:
    return k / 100


def tier_of(column: dict, draw: dict) -> str:
    hits = len(set(column["main_numbers"]) & set(draw["main_numbers"]))
    return f"{hits}+{int(column.get('bonus_number') == draw['bonus_number'])}"


def is_auto(play: dict) -> bool:
    """Sonucu çekilişten hesaplanan kayıt: kolonları bilinen Şans Topu kuponu."""
    return play["kind"] == "coupon" and play["game"] == "sanstopu"


def is_override(play: dict) -> bool:
    """Otomatik hesap yerine kullanıcının elle yazdığı kazanç geçerli."""
    return is_auto(play) and play.get("won") is not None


def settle(play: dict, draw: Optional[dict]) -> dict:
    """{state, won_k (bilinen kısım), hits: [{tier, count, prize}]}"""
    if not is_auto(play):
        won = play.get("won")
        return {"state": WAIT_USER if won is None else SETTLED, "won_k": kurus(won or 0), "hits": []}
    if not draw:
        return {"state": WAIT_DRAW, "won_k": 0, "hits": []}
    counts = Counter(tier_of(c, draw) for c in play["columns"])
    prizes = draw.get("prizes") or {}
    hits = [{"tier": t, "count": counts[t], "prize": prizes.get(t)} for t in PRIZE_KEYS if counts[t]]
    waiting = any(h["prize"] is None for h in hits)
    return {"state": WAIT_PRIZE if waiting else SETTLED, "hits": hits,
            "won_k": sum(kurus(h["prize"]) * h["count"] for h in hits if h["prize"] is not None)}


def public_play(play: dict, draw: Optional[dict]) -> dict:
    s = settle(play, draw)
    auto_won = tl(s["won_k"]) if is_auto(play) and s["state"] == SETTLED else None
    override = is_override(play)
    if override:
        s = {**s, "state": SETTLED, "won_k": kurus(play["won"])}
    out = {k: play.get(k) for k in ("id", "kind", "game", "name", "date", "column_count", "column_price", "paid",
                                    "coupon_id", "group_id", "group_name", "created_at")}
    out["game_label"] = play.get("game_name") or GAME_LABELS[play["game"]]
    settled = s["state"] == SETTLED
    # Kesinleşmeyen kaydın neti yoktur (None): 0 TL kazanılmış gibi gösterilmez
    out.update(state=s["state"], state_label="Kazanç elle girildi" if override else STATE_LABELS[s["state"]],
               hits=s["hits"], auto=is_auto(play), won_override=override, auto_won=auto_won,
               won=tl(s["won_k"]) if settled or s["won_k"] else None,
               net=tl(s["won_k"] - kurus(play["paid"])) if settled else None)
    return out


def totals(rows: Iterable[dict]) -> dict:
    """rows: public_play çıktıları. pending > 0 ise kazanç ve net henüz kesin değildir."""
    rows = list(rows)
    spent, won = sum(kurus(r["paid"]) for r in rows), sum(kurus(r["won"] or 0) for r in rows)
    pending = [r for r in rows if r["state"] != SETTLED]
    return {"spent": tl(spent), "won": tl(won), "net": tl(won - spent), "records": len(rows), "pending": len(pending),
            "pending_states": dict(Counter(r["state"] for r in pending)),
            "back_per_100": round(100 * won / spent, 2) if spent else None}


def summary(rows: List[dict], month: str) -> dict:
    """Seçilen ay, o aya kadar son 12 ay ve yıl başından o ayın sonuna kadar olan toplamlar."""
    by_month: Dict[str, List[dict]] = {}
    for r in rows:
        by_month.setdefault(r["date"][:7], []).append(r)
    now = by_month.get(month, [])
    games: Dict[str, List[dict]] = {}
    for r in now:
        games.setdefault(r["game_label"], []).append(r)
    months = [shift_month(month, i) for i in range(-11, 1)]
    year = [r for r in rows if month[:4] + "-01" <= r["date"][:7] <= month]
    return {
        "month": month,
        "current": {**totals(now), "days": len({r["date"] for r in now}),
                    "columns": sum(r["column_count"] or 0 for r in now)},
        "games": sorted(({"game": g, "columns": sum(r["column_count"] or 0 for r in rs), **totals(rs)}
                         for g, rs in games.items()), key=lambda x: (-x["spent"], x["game"])),
        "months": [{"month": m, **{k: v for k, v in totals(by_month.get(m, [])).items()
                                   if k in ("spent", "won", "net", "pending")}} for m in months],
        "year": totals(year),
        "years": sorted({int(r["date"][:4]) for r in rows}),
    }
