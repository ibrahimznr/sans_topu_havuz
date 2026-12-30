"""Aylık limit, mola modu, bilgi notları ve veri silme (çalışan backend gerekir)."""
import io
import os
import sys
from datetime import datetime, timedelta, timezone

import pytest
import requests
from openpyxl import load_workbook

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import play_guard as pg  # noqa: E402
import plays as pl  # noqa: E402
from test_coupons import BASE, COUPONS, mongo as coupon_mongo, new_user  # noqa: E402,F401
from test_plays import PLAYED, PLAYS, cols, draft, play, records  # noqa: E402

NOW = datetime(2026, 12, 30, 12, tzinfo=timezone.utc)


@pytest.fixture(scope="module")
def mongo(coupon_mongo):  # noqa: F811
    db = coupon_mongo
    yield db
    ids = [u["id"] for u in db.users.find({"email": {"$regex": r"^test-kupon-.*@example\.com$"}}, {"id": 1})]
    for c in ("plays", "play_limits", "iddaa_coupons", "iddaa_matches"):
        db[c].delete_many({"user_id": {"$in": ids}})


def today():
    return pl.today_tr().isoformat()


def call(u, method, path, body=None, **k):
    return requests.request(method, f"{PLAYS}{path}", headers=u["h"], json=body, timeout=10, **k)


def limit(u, v):
    r = call(u, "PUT", "/limit", {"limit": v})
    assert r.status_code == 200, r.text
    return r.json()


def status(u):
    return call(u, "GET", "/status").json()


def spend(u, paid, **k):
    r = call(u, "POST", "", {"game": "kazikazan", "date": today(), "paid": paid, "won": 0, **k})
    assert r.status_code == 200, r.text
    return r.json()


def blocked(u, coupon):
    """Kupon üreten bütün uçlar: hepsi 403 dönmeli."""
    body = {"columns": cols(PLAYED[2])}
    return {
        "yeni": requests.post(COUPONS, headers=u["h"], json=body).status_code,
        "taslak değiştirme": requests.put(f"{COUPONS}/{coupon['id']}", headers=u["h"], json=body).status_code,
        "kaydetmeden dışa aktarma": requests.post(f"{COUPONS}/export", headers=u["h"], params={"format": "png"}, json=body).status_code,
        "optimize": requests.post(f"{COUPONS}/optimize", headers=u["h"], json={"count": 1}).status_code,
        "dosyadan aktarma": requests.post(f"{COUPONS}/scan", headers=u["h"], files={"file": ("a.png", b"x")}).status_code,
        "iddaa": requests.post(f"{BASE}/api/iddaa/coupons", headers=u["h"], json={"selections": [{"match_id": "x", "market": "MS", "pick": "1"}]}).status_code,
    }


def ids(u):
    return requests.post(f"{BASE}/api/id-generator/generate", headers=u["h"], json={"min_value": 1, "max_value": 9, "count": 2}).status_code


# ---------- Saf kurallar ----------
def test_limit_rules():
    now = NOW
    assert pg.change_limit({}, 1000, now) == {"limit_k": 1000, "pending": None}
    assert pg.change_limit({"limit_k": 1000, "pending": {"limit_k": 5000, "at": "x"}}, 800, now) == {"limit_k": 800, "pending": None}
    up = pg.change_limit({"limit_k": 1000}, 2000, now)
    assert up["limit_k"] == 1000 and up["pending"]["limit_k"] == 2000
    assert pg.change_limit({"limit_k": 1000}, None, now)["limit_k"] == 1000  # kaldırma da bekler
    assert pg.due(up, now + timedelta(days=7) - timedelta(seconds=1))["limit_k"] == 1000
    assert pg.due(up, now + timedelta(days=7))["limit_k"] == 2000
    assert [pg.level_of(x, 1000) for x in (499, 500, 799, 800, 999, 1000, 5000)] == [0, 50, 50, 80, 80, 100, 100]


def test_break_calendar_in_istanbul():
    at = lambda *a: datetime(*a, tzinfo=timezone.utc)  # noqa: E731
    assert pg.break_end("week", NOW) == at(2027, 1, 6, 12)
    assert pg.break_end("month", at(2027, 1, 31, 12)) == at(2027, 2, 28, 12)
    assert pg.break_end("quarter", at(2026, 11, 30, 12)) == at(2027, 2, 28, 12)
    assert pg.break_end("month", at(2026, 12, 31, 21, 30)) == at(2027, 1, 31, 21, 30)  # Türkiye'de 1 Ocak 00:30


def test_lock_ends_with_the_istanbul_month():
    doc = {"locked_month": "2026-12", "carry": {"month": "2026-12", "k": 5}}
    assert pg.due(doc, datetime(2026, 12, 31, 20, 59, tzinfo=timezone.utc))["locked_month"] == "2026-12"
    after = pg.due(doc, datetime(2026, 12, 31, 21, 0, tzinfo=timezone.utc))
    assert after["locked_month"] is None and after["carry"] is None


def item(day, paid, created, won=0, draw_at=None):
    d = {"id": "x", "kind": "manual", "game": "iddaa", "date": day, "paid": paid, "won": won, "column_count": None, "columns": [],
         "created_at": created.isoformat(), "won_at": created.isoformat() if won is not None else None}
    return d, None, pl.public_play(d, None)


def kinds(items):
    return [n["kind"] for n in pg.notices(items, NOW)]


def test_month_high_notice():
    old = [item(f"2026-{m}-10", 100, NOW - timedelta(days=90), won=None) for m in ("09", "10", "11")]
    assert kinds(old + [item("2026-12-05", 150, NOW - timedelta(days=9), won=None)]) == []  # tam %50: üstünde değil
    assert kinds(old + [item("2026-12-05", 151, NOW - timedelta(days=9), won=None)]) == ["month_high"]
    assert kinds([item("2026-12-05", 900, NOW - timedelta(days=9), won=None)]) == []  # karşılaştıracak geçmiş yok


def test_after_loss_notice():
    usual = [item("2026-12-0" + str(i), 100, NOW - timedelta(days=30 - i), won=None) for i in (1, 2, 3)]
    loss = item("2026-12-30", 100, NOW - timedelta(hours=5))
    big = lambda h, paid=300: item("2026-12-30", paid, NOW - timedelta(hours=h), won=None)  # noqa: E731
    assert kinds(usual + [loss, big(1)]) == ["after_loss"]
    assert kinds(usual + [loss, big(1, 100)]) == []             # her zamanki kadar
    assert kinds(usual + [loss, big(6)]) == []                  # kayıptan önce girilmiş
    assert kinds(usual + [item("2026-12-28", 100, NOW - timedelta(hours=30)), big(1)]) == []  # 24 saatten eski kayıp
    assert kinds(usual + [item("2026-10-01", 100, NOW - timedelta(hours=5)), big(1)]) == []   # eski kaydın bugün girilmesi
    text = " ".join(n["text"].lower() for n in pg.notices(usual + [loss, big(1)], NOW))
    assert not any(w in text for w in ("bağımlı", "telafi", "az kaldı", "kaçırma"))


# ---------- API ----------
def test_raise_waits_seven_days(mongo):
    u = new_user(mongo)
    assert limit(u, 100)["limit"] == 100
    s = limit(u, 500)
    assert s["limit"] == 100 and s["pending"]["limit"] == 500
    left = datetime.fromisoformat(s["pending"]["at"]) - datetime.now(timezone.utc)
    assert timedelta(days=6, hours=23) < left <= timedelta(days=7)
    c = draft(u)
    spend(u, 100)
    assert status(u)["locked"] and set(blocked(u, c).values()) == {403}  # artış beklerken eski limit geçerli
    assert call(u, "DELETE", "/limit/pending").json()["pending"] is None
    assert call(u, "DELETE", "/limit/pending").status_code == 400
    assert limit(u, None)["limit"] == 100 and limit(u, 80)["limit"] == 80 and status(u)["pending"] is None
    # Süre dolunca geçerli olur
    limit(u, 900)
    mongo.play_limits.update_one({"_id": u["id"]}, {"$set": {"pending.at": (datetime.now(timezone.utc) - timedelta(seconds=1)).isoformat()}})
    assert status(u)["limit"] == 900 and status(u)["pending"] is None
    assert status(u)["locked"]  # dolan ay, ay sonuna kadar kapalı kalır


def test_thresholds_count_only_spending(mongo):
    u = new_user(mongo)
    limit(u, 1000)
    seen = []
    for paid in (400, 100, 300, 200):
        spend(u, paid, won=5000)  # kazanç limiti yükseltmez
        seen.append(status(u)["level"])
    assert seen == [0, 50, 80, 100] and status(u)["spent"] == 1000


def test_full_limit_blocks_creation_but_not_recording(mongo):
    u = new_user(mongo)
    c, played = draft(u), draft(u, PLAYED[1], "Oynanmış")
    limit(u, 100)
    p = spend(u, 100)
    assert set(blocked(u, c).values()) == {403}, blocked(u, c)
    assert "limitiniz doldu" in requests.post(COUPONS, headers=u["h"], json={"columns": cols(PLAYED[2])}).json()["detail"]
    assert requests.put(f"{COUPONS}/{c['id']}", headers=u["h"], json={"name": "Yeni ad", "columns": c["columns"]}).status_code == 200
    assert play(u, [played["id"]], today()).status_code == 200  # oynanmış kupon her zaman kaydedilir
    spend(u, 50)
    # Kaydı küçültmek ya da silmek kilidi açmaz
    assert call(u, "PUT", f"/{p['id']}", {"game": "kazikazan", "date": today(), "paid": 1, "won": 0}).status_code == 200
    for r in records(u):
        assert call(u, "DELETE", f"/{r['id']}").status_code == 200
    assert records(u) == [] and set(blocked(u, c).values()) == {403}


def test_deleting_all_data_keeps_limit_and_break(mongo):
    u = new_user(mongo)
    c = draft(u)
    limit(u, 1000)
    limit(u, 5000)
    assert play(u, [c["id"]], today()).status_code == 200
    spend(u, 700)
    assert call(u, "DELETE", "").status_code == 400 and len(records(u)) == 2  # onaysız silinmez
    assert call(u, "DELETE", "", params={"confirm": "true"}).json()["deleted"] == 2
    s = status(u)
    assert records(u) == [] and (s["limit"], s["spent"], s["pending"]["limit"]) == (1000, 850, 5000)
    assert requests.get(COUPONS, headers=u["h"]).json()[0]["status"] == "taslak"
    spend(u, 150)
    assert status(u)["locked"]
    call(u, "POST", "/break", {"kind": "week"})
    call(u, "DELETE", "", params={"confirm": "true"})
    assert status(u)["break"] and set(blocked(u, c).values()) == {403} and ids(u) == 403


def test_break_cannot_be_ended_or_shortened(mongo):
    u = new_user(mongo)
    c = draft(u)
    p = play(u, [c["id"]], today()).json()[0]
    other = draft(u, PLAYED[1], "Bekleyen")
    assert ids(u) == 200
    first = call(u, "POST", "/break", {"kind": "month"}).json()["break"]["until"]
    assert set(blocked(u, other).values()) == {403} and ids(u) == 403
    assert call(u, "POST", "/break", {"kind": "week"}).status_code == 409
    for method in ("DELETE", "PUT", "PATCH"):
        assert call(u, method, "/break", {"until": None}).status_code in (404, 405, 422)
    assert status(u)["break"]["until"] == first
    # Günlük, geçmiş ve sonuç açık
    for path in ("", "/summary", "/status", "/export-excel", "/export-all"):
        assert call(u, "GET", path).status_code == 200
    assert call(u, "PUT", f"/{p['id']}", {"date": today(), "paid": 140}).status_code == 200
    assert play(u, [other["id"]], today()).status_code == 200
    assert requests.get(COUPONS, headers=u["h"]).status_code == 200
    longer = call(u, "POST", "/break", {"kind": "quarter"}).json()["break"]["until"]
    assert longer > first
    mongo.play_limits.update_one({"_id": u["id"]}, {"$set": {"break_until": (datetime.now(timezone.utc) - timedelta(seconds=1)).isoformat()}})
    assert status(u)["break"] is None and ids(u) == 200


def test_settings_are_private_and_validated(mongo):
    a, b = new_user(mongo), new_user(mongo)
    limit(a, 300)
    call(a, "POST", "/break", {"kind": "week"})
    s = status(b)
    assert s["limit"] is None and s["break"] is None and s["create_block"] is None and ids(b) == 200
    for path in ("/status", "/export-all"):
        assert requests.get(f"{PLAYS}{path}").status_code == 401
    assert requests.delete(PLAYS, params={"confirm": "true"}).status_code == 401
    for bad in (0, -5, "x"):
        assert call(b, "PUT", "/limit", {"limit": bad}).status_code == 422
    assert call(b, "PUT", "/limit", {"limit": None}).status_code == 400
    assert call(b, "POST", "/break", {"kind": "day"}).status_code == 422
    wb = load_workbook(io.BytesIO(call(a, "GET", "/export-all").content))
    assert wb.sheetnames == ["Kayıtlar", "Kolonlar", "Limit ve mola"] and wb["Limit ve mola"]["B1"].value == 300


def test_shared_links_never_show_money(mongo):
    u = new_user(mongo)
    c = draft(u)
    token = requests.post(f"{COUPONS}/{c['id']}/share", headers=u["h"]).json()["share_token"]
    limit(u, 300)
    play(u, [c["id"]], today())
    body = requests.get(f"{COUPONS}/shared/{token}").json()
    assert set(body) == {"name", "game", "status", "columns", "updated_at"} and body["status"] == "taslak"
    m = requests.post(f"{BASE}/api/iddaa/matches", headers=u["h"], json={
        "code": "987", "home": "A", "away": "B", "match_date": "2026-12-30", "match_time": "20:00",
        "predictions": [{"market": "MS", "pick": "1", "odd": 2.0}]})
    assert m.status_code == 200, m.text
    k = requests.post(f"{BASE}/api/iddaa/coupons", headers=u["h"], json={"stake": 77, "selections": [{"match_id": m.json()["id"], "market": "MS", "pick": "1"}]})
    assert k.status_code == 200 and k.json()["stake"] == 77
    t = requests.post(f"{BASE}/api/iddaa/coupons/{k.json()['id']}/share", headers=u["h"]).json()["share_token"]
    shared = requests.get(f"{BASE}/api/iddaa/shared/{t}").json()
    assert shared["stake"] is None and not [x for x in shared.values() if x in (77, 154)]
