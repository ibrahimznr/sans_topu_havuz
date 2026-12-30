"""/api/admin ve /api/site testleri. Site ayarlarını ve yasal metinleri değiştirdiği için yalnızca adı _test ile
biten bir veritabanında çalışır (README › Testler); gerçek veritabanında atlanır."""
import datetime as dt
import io
import os
import secrets
import uuid

import pytest
import requests
from dotenv import load_dotenv
from PIL import Image
from pymongo import MongoClient

load_dotenv(os.path.join(os.path.dirname(__file__), "..", ".env"))
BASE = os.environ.get("REACT_APP_BACKEND_URL", "http://localhost:8002").rstrip("/")
pytestmark = pytest.mark.skipif(not os.environ["DB_NAME"].endswith("_test"), reason="Yalnızca *_test veritabanında çalışır")
SITE_COLLECTIONS = ["site_banners", "site_stories", "site_campaigns", "site_media", "site_settings", "legal_versions",
                    "legal_drafts", "user_consents", "campaign_joins", "visitor_sessions", "admin_log"]


@pytest.fixture(scope="module")
def mongo():
    db = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
    wipe = lambda: [db[c].delete_many({}) for c in SITE_COLLECTIONS]  # noqa: E731
    wipe()
    yield db
    wipe()
    mine = {"email": {"$regex": "^test-admin-"}}
    db.coupons.delete_many({"user_id": {"$in": [u["id"] for u in db.users.find(mine)]}})
    db.users.delete_many(mine)


def register(**extra):
    body = {"email": f"test-admin-{uuid.uuid4().hex[:10]}@example.com", "password": secrets.token_urlsafe(12), **extra}
    r = requests.post(f"{BASE}/api/auth/register", json=body, timeout=10)
    return r, body


def make_user():
    r, body = register()
    assert r.status_code == 200, r.text
    return {"id": r.json()["user"]["id"], "h": {"Authorization": f"Bearer {r.json()['token']}"}, **body}


@pytest.fixture(scope="module")
def admin(mongo):
    u = make_user()
    mongo.users.update_one({"id": u["id"]}, {"$set": {"is_admin": True}})
    return u


def call(method, path, u=None, **kw):
    return requests.request(method, f"{BASE}/api{path}", headers=u and u["h"], timeout=15, **kw)


def png(**save):
    b = io.BytesIO()
    Image.new("RGB", (2000, 1000), "#123456").save(b, "PNG", **save)
    return b.getvalue()


def test_every_admin_endpoint_requires_admin(mongo):
    paths = call("GET", "/../openapi.json").json()["paths"]
    plain, n = make_user(), 0
    for path, ops in paths.items():
        if not path.startswith("/api/admin"):
            continue
        for method in ops:
            url = path[4:].replace("{kind}", "banners").replace("{user_id}", plain["id"]).replace("{item_id}", "x").replace("{campaign_id}", "x")
            assert call(method.upper(), url, json={}).status_code == 401, (method, path)
            assert call(method.upper(), url, plain, json={}).status_code == 403, (method, path)
            n += 1
    assert n >= 18
    assert mongo.users.find_one({"id": plain["id"]})


def test_cannot_self_promote_on_register(mongo):
    r, _ = register(is_admin=True)
    assert r.status_code == 200
    assert not mongo.users.find_one({"id": r.json()["user"]["id"]}).get("is_admin")


def test_users_list_detail_and_games(admin):
    u = make_user()
    r = call("POST", "/coupons", u, json={"name": "K", "game": "superloto", "columns": [{"main_numbers": [1, 2, 3, 4, 5, 6]}]})
    assert r.status_code in (200, 201), r.text
    d = call("GET", "/admin/users", admin, params={"q": u["email"][:20]}).json()
    assert d["total"] == 1 and d["items"][0]["games"] == {"sanstopu": 0, "superloto": 1, "iddaa": 0}
    detail = call("GET", f"/admin/users/{u['id']}", admin)
    assert detail.json()["coupons"][0]["columns"] == 1 and "password" not in detail.text
    assert call("GET", "/admin/users", admin, params={"q": ".*"}).json()["total"] == 0  # arama düzenli ifade değildir


def test_block_unblock_and_delete(admin, mongo):
    u = make_user()
    path = f"/admin/users/{u['id']}"
    assert call("PATCH", path, admin, json={"blocked": True}).status_code == 200
    assert call("GET", "/auth/me", u).status_code == 401
    assert call("POST", "/auth/login", json={"email": u["email"], "password": u["password"]}).status_code == 403
    assert call("PATCH", path, admin, json={"is_admin": True}).status_code == 400
    assert call("PATCH", path, admin, json={"blocked": False}).status_code == 200
    assert call("GET", "/auth/me", u).status_code == 200
    call("POST", "/coupons", u, json={"name": "K", "columns": [{"main_numbers": [1, 2, 3, 4, 5], "bonus_number": 1}]})
    assert mongo.coupons.count_documents({"user_id": u["id"]}) == 1
    assert call("DELETE", path, admin).status_code == 200
    assert mongo.coupons.count_documents({"user_id": u["id"]}) == 0 and call("GET", "/auth/me", u).status_code == 401


def test_admin_cannot_lock_self_out(admin):
    for body in ({"blocked": True}, {"is_admin": False}):
        assert call("PATCH", f"/admin/users/{admin['id']}", admin, json=body).status_code == 400
    assert call("DELETE", f"/admin/users/{admin['id']}", admin).status_code == 400


def test_media_is_reencoded_and_validated(admin):
    up = lambda data: call("POST", "/admin/media", admin, files={"file": ("a.png", data)})  # noqa: E731
    r = up(png())
    assert r.status_code == 200 and r.json()["width"] == 1600
    img = call("GET", f"/site/media/{r.json()['id']}")
    assert img.headers["content-type"] == "image/webp" and Image.open(io.BytesIO(img.content)).size == (1600, 800)
    assert up(b"<svg onload=alert(1)>").status_code == 400
    assert up(b"0" * (8 * 1024 * 1024 + 1)).status_code == 400


def test_banner_schedule_and_links(admin):
    at = lambda h: (dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=h)).isoformat()  # noqa: E731
    make = lambda **k: call("POST", "/admin/content/banners", admin, json={"title": "T", **k})  # noqa: E731
    live, planned = make(title="canlı", link="tab:superloto"), make(title="sonra", starts_at=at(1))
    ended, off = make(title="bitti", ends_at=at(-1)), make(title="kapalı", active=False)
    assert [r.json()["state"] for r in (live, planned, ended, off)] == ["live", "planned", "ended", "off"]
    assert [b["title"] for b in call("GET", "/site/home").json()["banners"]] == ["canlı"]
    for bad in ({"link": "javascript:alert(1)"}, {"starts_at": at(2), "ends_at": at(1)}, {"title": ""}, {"image_id": "0" * 32}, {"x": 1}):
        assert make(**bad).status_code in (400, 422), bad
    bid = live.json()["id"]
    assert call("PUT", f"/admin/content/banners/{bid}", admin, json={"title": "yeni"}).json()["title"] == "yeni"
    assert call("DELETE", f"/admin/content/banners/{bid}", admin).status_code == 200
    assert call("GET", "/site/home").json()["banners"] == []


def test_story_slides(admin):
    make = lambda slides: call("POST", "/admin/content/stories", admin, json={"title": "H", "slides": slides})  # noqa: E731
    assert make([]).status_code == 422 and make([{}]).status_code == 422 and make([{"text": "a"}] * 11).status_code == 422
    assert make([{"heading": "Merhaba", "seconds": 5}, {"text": "iki"}]).status_code == 200
    assert len(call("GET", "/site/home").json()["stories"][0]["slides"]) == 2


def test_campaign_join(admin):
    u = make_user()
    mk = lambda **k: call("POST", "/admin/content/campaigns", admin, json={"title": "K", **k}).json()["id"]  # noqa: E731
    cid, closed = mk(joinable=True), mk()
    assert call("POST", f"/site/campaigns/{cid}/join").status_code == 401
    assert [call("POST", f"/site/campaigns/{cid}/join", u).status_code for _ in range(2)] == [200, 200]
    assert call("POST", f"/site/campaigns/{closed}/join", u).status_code == 400
    assert call("GET", "/site/my-campaigns", u).json() == [cid]
    assert [j["email"] for j in call("GET", f"/admin/campaigns/{cid}/joins", admin).json()] == [u["email"]]


def test_visitor_tracking_is_anonymous(admin, mongo):
    sid = uuid.uuid4().hex
    t = lambda **k: call("POST", "/site/track", json={"sid": sid, "kind": "view", "page": "dashboard", **k})  # noqa: E731
    assert t().status_code == 204 and t(page="superloto").status_code == 204
    assert t(page="<b>").status_code == 422 and t(email="a").status_code == 422
    row = next(r for r in call("GET", "/admin/visitors", admin).json()["items"] if r["key"] == sid[:6])
    assert row["online"] and row["views"] == 2 and [e["page"] for e in row["events"]] == ["superloto", "dashboard"]
    assert set(mongo.visitor_sessions.find_one({"_id": sid})) == {"_id", "first_at", "last_at", "device", "page", "member", "left", "views", "events"}
    t(kind="leave")
    row = next(r for r in call("GET", "/admin/visitors", admin).json()["items"] if r["key"] == sid[:6])
    assert not row["online"]
    t(kind="ping", member=True)
    assert all(r["key"] != sid[:6] for r in call("GET", "/admin/visitors", admin).json()["items"])
    assert call("GET", "/admin/overview", admin).json()["visits"][-1]["n"] >= 1


def test_settings_and_legal_flow(admin, mongo):
    base = {"registration_open": True, "visitor_tracking": True, "contact_email": "", "announcement": ""}
    put = lambda **k: call("PUT", "/admin/settings", admin, json={**base, **k})  # noqa: E731
    assert put(registration_open=False, visitor_tracking=False).status_code == 200
    assert register()[0].status_code == 403
    sid = uuid.uuid4().hex
    call("POST", "/site/track", json={"sid": sid, "kind": "view", "page": "dashboard"})
    assert not mongo.visitor_sessions.find_one({"_id": sid})
    assert put().json()["contact_email"] is None
    assert put().json()["sanstopu_column_price"] == 15  # varsayılan
    assert put(sanstopu_column_price=22.5).json()["sanstopu_column_price"] == 22.5
    assert put().json()["sanstopu_column_price"] == 22.5  # verilmezse değişmez
    assert call("GET", "/site/home").json()["settings"]["sanstopu_column_price"] == 22.5
    assert put(sanstopu_column_price=0).status_code == 422

    text = "Deneme metni. " * 10
    pub = lambda body: call("POST", "/admin/legal/sozlesme/publish", admin, json={"title": "Sözleşme", "body": body})  # noqa: E731
    assert call("PUT", "/admin/legal/sozlesme", admin, json={"title": "Sözleşme", "body": "x"}).status_code == 200
    assert call("GET", "/site/legal/sozlesme").status_code == 404  # taslak sitede görünmez
    assert pub(text + "[DOLDURULACAK: unvan]").status_code == 400
    assert pub(text).json()["version"] == 1 and pub(text).status_code == 400
    assert register()[0].status_code == 400 and register(accepted={"sozlesme": 2})[0].status_code == 400
    r, _ = register(accepted={"sozlesme": 1})
    assert r.status_code == 200
    assert pub(text + "2").json()["version"] == 2 and register(accepted={"sozlesme": 1})[0].status_code == 400
    c = call("GET", f"/admin/users/{r.json()['user']['id']}", admin).json()["consents"]
    assert [(x["kind"], x["version"]) for x in c] == [("sozlesme", 1)]
    assert any("Yasal metin" in x["action"] for x in call("GET", "/admin/log", admin).json())
    mongo.legal_versions.delete_many({})
