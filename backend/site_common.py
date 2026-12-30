"""Site içeriği (banner, hikâye, kampanya, metin, ayar) için yönetim ve site uçlarının ortak parçaları."""
import re
from datetime import datetime, timezone
from typing import Optional

LEGAL_KINDS = {
    "aydinlatma": "KVKK Aydınlatma Metni",
    "sozlesme": "Kullanıcı Sözleşmesi",
    "gizlilik": "Gizlilik ve Çerez Politikası",
}
# Kayıt olurken gösterilenler: aydınlatma metni "okudum", sözleşme "kabul ediyorum" olarak ayrı ayrı işaretlenir
REGISTER_KINDS = ("aydinlatma", "sozlesme")
CONTENT = {"banners": "site_banners", "stories": "site_stories", "campaigns": "site_campaigns"}
DEFAULT_SETTINGS = {"registration_open": True, "visitor_tracking": True, "contact_email": None, "announcement": None,
                    "sanstopu_column_price": 15}
ID_RE = re.compile(r"^[0-9a-f]{32}$")
LINK_RE = re.compile(r"^(tab:[a-z0-9]{1,30}|https?://[^\s\"'<>]{3,500})$")


def now() -> datetime:
    return datetime.now(timezone.utc)


def iso(d: Optional[datetime]) -> Optional[str]:
    """Mongo tarihleri dilimsiz UTC döner; istemciye her zaman Z ile gider."""
    if d is None:
        return None
    if d.tzinfo:
        d = d.astimezone(timezone.utc).replace(tzinfo=None)
    return d.isoformat(timespec="seconds") + "Z"


def jsonable(doc: dict) -> dict:
    out = {}
    for k, v in doc.items():
        if k != "_id":
            out[k] = iso(v) if isinstance(v, datetime) else v
    return out


def live_filter() -> dict:
    """Yayında: etkin, başlama zamanı gelmiş ve bitiş zamanı geçmemiş."""
    t = now()
    return {"active": True, "$and": [{"$or": [{"starts_at": None}, {"starts_at": {"$lte": t}}]},
                                     {"$or": [{"ends_at": None}, {"ends_at": {"$gt": t}}]}]}


async def get_settings(db) -> dict:
    doc = await db.site_settings.find_one({"_id": "site"}) or {}
    return {k: doc.get(k, v) for k, v in DEFAULT_SETTINGS.items()}


async def current_legal(db, kind: str) -> Optional[dict]:
    return await db.legal_versions.find_one({"kind": kind}, {"_id": 0}, sort=[("version", -1)])
