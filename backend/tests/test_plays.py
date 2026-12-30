"""Harcama günlüğü: oynandı işareti, otomatik sonuç, özet (çalışan backend gerekir; hesaplar @example.com, sonda silinir)."""
import io
import os
import sys
import uuid
from datetime import datetime, timezone

import pytest
import requests
from openpyxl import load_workbook

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import plays as pl  # noqa: E402
from test_coupons import BASE, COUPONS, mongo as coupon_mongo, new_user  # noqa: E402,F401

PLAYS, DRAWS = f"{BASE}/api/plays", f"{BASE}/api/draws"
DRAW = {"main_numbers": [6, 14, 25, 29, 31], "bonus_number": 13}
PRIZES = {"2+1": 70.95, "0+1": 34.90}
# oynanmış_kupon_01-04
PLAYED = [
    [([1, 9, 10, 31, 32], 4), ([16, 17, 21, 30, 31], 3), ([2, 6, 19, 23, 28], 4), ([12, 14, 20, 29, 34], 3), ([15, 17, 20, 23, 24], 2),
     ([4, 12, 22, 31, 33], 9), ([6, 11, 27, 29, 30], 11), ([7, 10, 18, 20, 25], 11), ([8, 10, 21, 23, 27], 6), ([8, 12, 16, 19, 25], 7)],
    [([3, 24, 27, 28, 34], 7), ([3, 13, 16, 20, 26], 12), ([2, 3, 11, 21, 33], 8), ([1, 22, 26, 28, 30], 10), ([9, 11, 15, 22, 34], 13),
     ([7, 14, 19, 30, 32], 6), ([4, 6, 9, 14, 17], 12), ([5, 13, 25, 29, 33], 4), ([1, 2, 5, 7, 15], 5), ([2, 18, 24, 26, 32], 1)],
    [([7, 12, 13, 16, 31], 4), ([6, 17, 19, 22, 31], 1), ([4, 12, 15, 28, 34], 3), ([6, 16, 24, 30, 33], 7), ([2, 3, 8, 27, 32], 12),
     ([10, 15, 17, 29, 32], 7), ([4, 14, 19, 26, 27], 14), ([10, 11, 13, 19, 23], 13), ([8, 12, 21, 26, 30], 10), ([9, 14, 25, 30, 32], 3)],
    [([3, 4, 10, 21, 24], 6), ([3, 11, 20, 31, 33], 2), ([5, 9, 11, 18, 28], 1), ([1, 12, 14, 18, 24], 9), ([6, 7, 18, 21, 29], 13),
     ([5, 24, 25, 26, 29], 8), ([1, 2, 9, 23, 34], 8), ([5, 13, 20, 22, 34], 10), ([1, 7, 20, 25, 27], 11), ([2, 15, 22, 25, 33], 5)],
]


@pytest.fixture(scope="module")
def mongo(coupon_mongo):  # noqa: F811
    db = coupon_mongo
    yield db
    ids = [u["id"] for u in db.users.find({"email": {"$regex": r"^test-kupon-.*@example\.com$"}}, {"id": 1})]
    db.plays.delete_many({"user_id": {"$in": ids}})


@pytest.fixture
def day(mongo):
    """Her testin kendi çekiliş günü (eski ve gerçek çekilişle çakışmayan tarih); sonda o günün çekilişi silinir."""
    n = uuid.uuid4().int
    d = f"{2001 + n % 9}-{n // 9 % 12 + 1:02d}-{n // 108 % 28 + 1:02d}"
    assert not mongo.draws.find_one({"draw_date": d})
    yield d
    mongo.draws.delete_many({"draw_date": d})


def cols(pairs):
    return [{"main_numbers": m, "bonus_number": b} for m, b in pairs]


def draft(u, pairs=None, name="Kupon", **k):
    r = requests.post(COUPONS, headers=u["h"], json={"name": name, "columns": cols(pairs or PLAYED[0]), **k}, timeout=10)
    assert r.status_code == 200, r.text
    return r.json()


def play(u, ids, date, **k):
    return requests.post(f"{PLAYS}/coupons", headers=u["h"], json={"items": [{"coupon_id": i} for i in ids], "date": date, **k}, timeout=10)


def month(u, date):
    r = requests.get(f"{PLAYS}/summary", headers=u["h"], params={"year": date[:4], "month": int(date[5:7])}, timeout=10)
    assert r.status_code == 200, r.text
    return r.json()


def records(u, **p):
    return requests.get(PLAYS, headers=u["h"], params={"scope": "all", **p}, timeout=10).json()


def save_draw(day, **k):
    return requests.post(DRAWS, json={**DRAW, "draw_date": day, **k}, timeout=20)


# ---------- Hesaplar ----------
def test_real_draw_of_30_december():
    """Verilen örnek: 30.12.2026, 4 x 10 kolon, 600,00 harcama, 140,75 kazanç, net -459,25."""
    draw = {**DRAW, "draw_date": "2026-12-30", "prizes": PRIZES}
    rows = [pl.public_play({"id": str(i), "kind": "coupon", "game": "sanstopu", "name": f"oynanmış_kupon_0{i + 1}", "date": "2026-12-30",
                            "columns": cols(c), "column_count": 10, "column_price": 15, "paid": 150}, draw) for i, c in enumerate(PLAYED)]
    assert [r["won"] for r in rows] == [0, 34.9, 34.9, 70.95]
    s = pl.summary(rows, "2026-12")
    assert (s["current"]["spent"], s["current"]["won"], s["current"]["net"]) == (600.00, 140.75, -459.25)
    assert s["current"]["pending"] == 0 and s["current"]["columns"] == 40 and s["current"]["days"] == 1
    assert s["year"]["net"] == -459.25 and s["year"]["back_per_100"] == 23.46


def test_all_nine_tiers():
    base = DRAW["main_numbers"]
    other = [1, 2, 3, 4, 5]
    got = [pl.tier_of({"main_numbers": base[:h] + other[h:], "bonus_number": 13 if b else 1}, DRAW) for h in range(6) for b in (0, 1)]
    assert set(pl.PRIZE_KEYS) == set(got) - {"0+0", "1+0", "2+0"}


def test_month_edges_use_istanbul_time():
    at = lambda *a: datetime(*a, tzinfo=timezone.utc)  # noqa: E731
    assert pl.month_of(at(2026, 12, 31, 20, 59, 59)) == "2026-12"
    assert pl.month_of(at(2026, 12, 31, 21, 0)) == "2027-01"  # Türkiye'de 00:00
    assert str(pl.today_tr(at(2027, 2, 28, 21, 0))) == "2027-03-01"
    assert pl.shift_month("2027-01", -1) == "2026-12" and pl.shift_month("2026-12", 1) == "2027-01"
    row = {"game_label": "x", "paid": 10, "won": 0, "state": pl.SETTLED, "column_count": 1}
    s = pl.summary([{**row, "date": "2026-11-30"}, {**row, "date": "2026-12-01"}, {**row, "date": "2026-12-31"}, {**row, "date": "2027-01-01"}], "2026-12")
    assert s["current"]["spent"] == 20 and s["year"]["spent"] == 30
    assert [m["month"] for m in s["months"]][0] == "2026-01" and len(s["months"]) == 12


# ---------- Uçtan uca ----------
def test_four_coupons_end_to_end(mongo, day):
    u = new_user(mongo)
    ids = [draft(u, c, f"oynanmış_kupon_0{i + 1}")["id"] for i, c in enumerate(PLAYED)]
    draft(u, PLAYED[0], "taslak kalan")
    assert month(u, day)["current"]["records"] == 0 and records(u) == []  # taslak harcama değildir
    r = play(u, ids, day, group=True, group_name="Çarşamba")
    assert r.status_code == 200, r.text
    assert {x["state"] for x in r.json()} == {"cekilis_bekleniyor"} and len({x["group_id"] for x in r.json()}) == 1
    assert all(x["net"] is None and x["won"] is None for x in r.json())

    # Çekiliş tutarsız kaydedilir: kazananlar tutar bekler, 0 TL kesinleşmiş sayılmaz
    assert save_draw(day).status_code == 200
    states = {x["name"]: x for x in records(u)}
    assert states["oynanmış_kupon_01"]["state"] == "kesin" and states["oynanmış_kupon_01"]["net"] == -150
    assert states["oynanmış_kupon_04"]["state"] == "tutar_bekleniyor" and states["oynanmış_kupon_04"]["net"] is None
    assert month(u, day)["current"]["pending"] == 3

    for _ in range(3):  # aynı çekiliş yeniden kaydedilince kazanç katlanmaz, ikinci çekiliş açılmaz
        assert save_draw(day, prizes=PRIZES).status_code == 200
        cur = month(u, day)["current"]
        assert (cur["spent"], cur["won"], cur["net"], cur["pending"]) == (600, 140.75, -459.25, 0)
    assert mongo.draws.count_documents({"draw_date": day}) == 1
    assert save_draw(day).status_code == 400  # tutarsız tekrar eskisi gibi reddedilir


def test_same_coupon_counts_once(mongo, day):
    u = new_user(mongo)
    c, other = draft(u), draft(u, PLAYED[1], "İkinci")
    assert play(u, [c["id"]], day).status_code == 200
    assert play(u, [c["id"]], day).status_code == 409
    assert play(u, [other["id"], c["id"]], day).status_code == 409  # toplu işaretlemenin yarısı kalmaz
    assert play(u, [other["id"], other["id"]], day).status_code == 422
    assert month(u, day)["current"]["spent"] == 150 and len(records(u)) == 1
    assert {x["name"]: x["status"] for x in requests.get(COUPONS, headers=u["h"]).json()} == {"Kupon": "oynandi", "İkinci": "taslak"}


def test_played_coupon_is_locked_until_unmarked(mongo, day):
    u = new_user(mongo)
    c = draft(u)
    p = play(u, [c["id"]], day).json()[0]
    new = {"name": "x", "columns": cols(PLAYED[1])}
    assert requests.put(f"{COUPONS}/{c['id']}", headers=u["h"], json=new).status_code == 409
    assert requests.delete(f"{COUPONS}/{c['id']}", headers=u["h"]).status_code == 409
    saved = requests.get(COUPONS, headers=u["h"]).json()[0]
    assert saved["columns"] == c["columns"] and saved["play"]["date"] == day
    assert requests.delete(f"{PLAYS}/{p['id']}", headers=u["h"]).status_code == 200
    assert requests.put(f"{COUPONS}/{c['id']}", headers=u["h"], json=new).status_code == 200
    assert records(u) == []


def test_price_is_frozen_in_the_record(mongo, day):
    u = new_user(mongo)
    before = mongo.site_settings.find_one({"_id": "site"})
    a, b, c = draft(u), draft(u, PLAYED[1], "B"), draft(u, PLAYED[2], "C")
    try:
        mongo.site_settings.update_one({"_id": "site"}, {"$set": {"sanstopu_column_price": 15}}, upsert=True)
        assert play(u, [a["id"]], day).json()[0]["paid"] == 150
        mongo.site_settings.update_one({"_id": "site"}, {"$set": {"sanstopu_column_price": 20}})
        assert play(u, [b["id"]], day).json()[0]["paid"] == 200
        r = requests.post(f"{PLAYS}/coupons", headers=u["h"], json={"items": [{"coupon_id": c["id"], "paid": 99.5}], "date": day})
        assert r.json()[0]["paid"] == 99.5 and r.json()[0]["column_price"] == 20
        assert {x["name"]: (x["paid"], x["column_price"]) for x in records(u)}["Kupon"] == (150, 15)
    finally:
        mongo.site_settings.delete_one({"_id": "site"})
        if before:
            mongo.site_settings.insert_one(before)


def test_manual_records_edit_filter_delete(mongo, day):
    u = new_user(mongo)
    add = lambda **k: requests.post(PLAYS, headers=u["h"], json={"date": day, "paid": 100, **k})  # noqa: E731
    waiting = add(game="millipiyango").json()
    assert waiting["state"] == "kazanc_girilmedi" and waiting["net"] is None
    won = add(game="kazikazan", won=250.5).json()
    assert won["net"] == 150.5
    assert add(game="diger").status_code == 422 and add(game="diger", game_name="At yarışı").json()["game_label"] == "At yarışı"
    assert add(game="iddaa", paid=0).status_code == 422 and add(game="iddaa", paid=-5).status_code == 422
    assert add(game="iddaa", date="2026-02-30").status_code == 422
    assert [x["game"] for x in records(u, game="kazikazan")] == ["kazikazan"]
    r = requests.put(f"{PLAYS}/{waiting['id']}", headers=u["h"], json={"game": "millipiyango", "date": day, "paid": 120, "won": 0})
    assert r.status_code == 200 and r.json()["net"] == -120 and r.json()["state"] == "kesin"
    s = month(u, day)
    assert s["current"]["spent"] == 320 and {g["game"] for g in s["games"]} == {"Kazı Kazan", "Milli Piyango", "At yarışı"}
    assert requests.delete(f"{PLAYS}/{won['id']}", headers=u["h"]).status_code == 200 and len(records(u)) == 2


def test_coupon_win_can_be_typed_by_hand(mongo, day):
    """Elle yazılan kazanç otomatik hesabın yerine geçer, fark nete yansır; boşaltılınca otomatik hesap döner."""
    u = new_user(mongo)
    p = play(u, [draft(u, PLAYED[3])["id"]], day).json()[0]
    edit = lambda **k: requests.put(f"{PLAYS}/{p['id']}", headers=u["h"], json={"date": day, "paid": 150, **k})  # noqa: E731
    r = edit(won=70.95).json()  # çekiliş henüz kayıtlı değilken
    assert (r["state"], r["won"], r["net"], r["won_override"]) == ("kesin", 70.95, -79.05, True)
    save_draw(day)              # ikramiye tutarı girilmemiş çekiliş kaydı bozmaz
    cur = month(u, day)["current"]
    assert (cur["spent"], cur["won"], cur["net"], cur["pending"]) == (150, 70.95, -79.05, 0)
    save_draw(day, prizes=PRIZES)  # otomatik tutar elle girilenin üstüne eklenmez
    assert edit(won=200).json()["net"] == 50 and month(u, day)["current"]["won"] == 200
    assert records(u)[0]["auto_won"] == 70.95
    assert edit(won=0).json()["net"] == -150 and month(u, day)["current"]["pending"] == 0
    r = edit(won=None).json()
    assert (r["won"], r["net"], r["won_override"]) == (70.95, -79.05, False)
    assert edit(won=-1).status_code == 422
    b = new_user(mongo)
    assert requests.put(f"{PLAYS}/{p['id']}", headers=b["h"], json={"date": day, "paid": 1, "won": 9}).status_code == 404


def test_excel_export_and_formula_text(mongo, day):
    u = new_user(mongo)
    requests.post(PLAYS, headers=u["h"], json={"date": day, "paid": 100, "won": 40, "game": "kazikazan", "name": "=1+1"})
    r = requests.get(f"{PLAYS}/export-excel", headers=u["h"], params={"scope": "all"})
    ws = load_workbook(io.BytesIO(r.content))["Kayıtlar"]
    row = [c.value for c in ws[2]]
    assert row[1:3] == ["Kazı Kazan", "=1+1"] and row[6:9] == [100, 40, -60] and ws["C2"].data_type == "s"


def test_group_report_accepts_more_than_twenty(mongo):
    u = new_user(mongo)
    fives = [m for c in PLAYED for m, _ in c]
    r = requests.post(f"{PLAYS}/three-plus", headers=u["h"], json={"fives": fives}, timeout=20)
    assert r.status_code == 200 and 0.4 < r.json()["p3"] < 0.6
    assert play(u, [draft(u)["id"], draft(u, game="superloto", pairs=None, columns=[{"main_numbers": [1, 2, 3, 4, 5, 6]}])["id"]], "2026-12-30").status_code == 400


def test_prize_amounts_are_optional_and_checked(mongo, day):
    assert save_draw(day, prizes={"9+9": 1}).status_code == 422 and save_draw(day, prizes={"2+1": -1}).status_code == 422
    d = save_draw(day, prizes={"2+1": 70.95, "5+1": None}).json()
    assert d["prizes"] == {"2+1": 70.95}
    r = requests.put(f"{DRAWS}/{d['id']}/prizes", json={"prizes": {"0+1": 34.9}})
    assert r.status_code == 200 and r.json()["prizes"] == {"0+1": 34.9}


# ---------- Gizlilik ----------
def test_records_are_private(mongo, day):
    a, b = new_user(mongo), new_user(mongo)
    c = draft(a)
    token = requests.post(f"{COUPONS}/{c['id']}/share", headers=a["h"]).json()["share_token"]
    clean = requests.get(f"{COUPONS}/shared/{token}").json()
    p = play(a, [c["id"]], day).json()[0]
    assert requests.get(f"{COUPONS}/shared/{token}").json() == clean  # oynandığı bile görünmez
    assert records(b) == [] and month(b, day)["current"]["spent"] == 0
    for r in (requests.put(f"{PLAYS}/{p['id']}", headers=b["h"], json={"date": day, "paid": 1}),
              requests.delete(f"{PLAYS}/{p['id']}", headers=b["h"]), play(b, [c["id"]], day)):
        assert r.status_code == 404
    for path in ("", "/summary", "/export-excel"):
        assert requests.get(f"{PLAYS}{path}").status_code == 401
        assert requests.get(f"{PLAYS}{path}", headers={"Authorization": f"Bearer {token}"}).status_code == 401
    assert records(a)[0]["paid"] == 150
