"""/api/iddaa entegrasyon testleri (çalışan backend gerekir). Hesaplar çalışma anında üretilir, sonda silinir."""
import datetime as dt
import io
import os
import secrets
import sys
import uuid

import pytest
import requests
from dotenv import load_dotenv
from openpyxl import Workbook, load_workbook
from pymongo import MongoClient

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from iddaa_excel import odd_columns  # noqa: E402
from iddaa_routes import MARKETS, outcome, summarize  # noqa: E402

load_dotenv(os.path.join(os.path.dirname(__file__), "..", ".env"))
BASE = os.environ.get("REACT_APP_BACKEND_URL", "http://localhost:8002").rstrip("/")
API = f"{BASE}/api/iddaa"
USER_IDS = []  # yalnızca bu sürecin açtığı hesaplar silinir (xdist işçileri birbirininkini silmesin)


@pytest.fixture(scope="module")
def mongo():
    db = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
    yield db
    db.iddaa_matches.delete_many({"user_id": {"$in": USER_IDS}})
    db.iddaa_coupons.delete_many({"user_id": {"$in": USER_IDS}})
    db.users.delete_many({"id": {"$in": USER_IDS}})


@pytest.fixture
def user(mongo):
    return new_user()


def new_user():
    r = requests.post(f"{BASE}/api/auth/register", timeout=10, json={
        "email": f"test-iddaa-{uuid.uuid4().hex[:10]}@example.com", "password": secrets.token_urlsafe(12)})
    assert r.status_code == 200, r.text
    USER_IDS.append(r.json()["user"]["id"])
    return {"Authorization": f"Bearer {r.json()['token']}"}


def body(code="1001", **kw):
    return {"code": code, "league": "Test Ligi", "home": f"Ev {code}", "away": f"Dep {code}", "match_date": "2026-12-26",
            "match_time": "19:00", "predictions": [{"market": "MS", "pick": "1", "odd": 1.85},
                                                   {"market": "AU25", "pick": "Üst", "odd": 2.1},
                                                   {"market": "DIGER", "pick": "Korner 9,5 Üst", "odd": 1.5}], **kw}


def add(h, code="1001", **kw):
    r = requests.post(f"{API}/matches", headers=h, json=body(code, **kw))
    assert r.status_code == 200, r.text
    return r.json()


def coupon(h, *picks, **kw):
    sel = [{"match_id": m, "market": mk, "pick": p} for m, mk, p in picks]
    return requests.post(f"{API}/coupons", headers=h, json={"selections": sel, **kw})


def set_result(h, mid, **kw):
    return requests.put(f"{API}/matches/{mid}/result", headers=h, json=kw)


R = {"ht_home": 0, "ht_away": 1, "ft_home": 2, "ft_away": 1}


@pytest.mark.parametrize("market,win,lose", [
    ("MS", ["1"], ["X", "2"]), ("CS", ["1X", "12"], ["X2"]), ("IY", ["2"], ["1", "X"]),
    ("IYMS", ["2/1"], ["1/1", "2/2", "X/1"]), ("AU15", ["Üst"], ["Alt"]), ("AU25", ["Üst"], ["Alt"]),
    ("AU35", ["Alt"], ["Üst"]), ("KG", ["Var"], ["Yok"]), ("TG", ["2-3"], ["0-1", "4-5", "6+"])])
def test_outcomes(market, win, lose):
    assert all(outcome(market, p, R) == "won" for p in win)
    assert all(outcome(market, p, R) == "lost" for p in lose)
    assert outcome(market, win[0], None) == "pending" and outcome(market, win[0], {"void": True}) == "void"


def test_outcome_without_half_time_and_custom():
    r = {**R, "ht_home": None, "ht_away": None, "custom": [{"pick": "Korner", "won": True}]}
    assert outcome("IY", "1", r) == outcome("IYMS", "1/1", r) == outcome("DIGER", "Kart", r) == "pending"
    assert outcome("MS", "1", r) == outcome("DIGER", "Korner", r) == "won"


def test_summary():
    rows = [{"odd": 1.85, "state": "won"}, {"odd": 2.1, "state": "void"}]
    s = summarize(rows, 100)
    assert (s["status"], s["total_odd"], s["effective_odd"], s["max_win"], s["potential_win"]) == ("won", 3.89, 1.85, 185.0, 388.5)
    assert summarize(rows + [{"odd": 1.5, "state": "pending"}], None)["status"] == "pending"
    assert summarize(rows + [{"odd": 2, "state": "pending"}, {"odd": 2, "state": "lost"}], None)["status"] == "lost"
    summarize([{"odd": 1000, "state": "won"}] * 20, 1_000_000)


def test_login_required():
    for method, path in [("get", "matches"), ("post", "matches"), ("put", "matches/x"), ("delete", "matches/x"),
                         ("put", "matches/x/result"), ("delete", "matches/x/result"), ("get", "coupons"), ("post", "coupons"),
                         ("delete", "coupons/x"), ("post", "coupons/x/share"), ("delete", "coupons/x/share"), ("get", "coupons/x/export")]:
        assert getattr(requests, method)(f"{API}/{path}").status_code == 401, (method, path)


def test_match_validation(user):
    add(user)
    bad = [body(), body("12a"), body("2", home="A", away="a"), body("2", home="  "), body("2", match_time="25:00"),
           body("2", predictions=[{"market": "MS", "pick": "3", "odd": 2}]),
           body("2", predictions=[{"market": "YOK", "pick": "1", "odd": 2}]),
           body("2", predictions=[{"market": "MS", "pick": "1", "odd": 0.5}]),
           body("2", predictions=[{"market": "MS", "pick": "1", "odd": 2}] * 2)]
    for b in bad:
        assert requests.post(f"{API}/matches", headers=user, json=b).status_code in (400, 422), b
    add(user, match_date="2026-12-27")  # aynı kod başka tarihte olabilir


def test_full_flow(user):
    a, b = add(user, "1"), add(user, "2")
    r = coupon(user, (a["id"], "MS", "1"), (b["id"], "DIGER", "Korner 9,5 Üst"), name="Hafta sonu", stake=100)
    assert r.status_code == 200, r.text
    c = r.json()
    assert c["status"] == "pending" and c["total_odd"] == 2.78 and c["max_win"] == 277.5
    url = f"{API}/coupons/{c['id']}"
    get = lambda: requests.get(f"{API}/coupons", headers=user).json()[0]  # noqa: E731

    # Sonuç yokken sonuç kuponu yok; oran değişse de kupondaki oran sabit
    assert requests.get(f"{url}/export?result=true", headers=user).status_code == 400
    nb = body("1"); nb["predictions"] = [{"market": "MS", "pick": "1", "odd": 9}]
    assert requests.put(f"{API}/matches/{a['id']}", headers=user, json=nb).status_code == 200
    assert get()["total_odd"] == 2.78
    assert requests.delete(f"{API}/matches/{a['id']}", headers=user).status_code == 400

    assert set_result(user, a["id"], ht_home=3, ht_away=0, ft_home=2, ft_away=0).status_code == 422
    assert set_result(user, a["id"], ht_home=1, ft_home=2, ft_away=0).status_code == 422
    assert set_result(user, a["id"], ft_home=2, ft_away=0).status_code == 200
    assert get()["status"] == "pending" and get()["settled"] == 1
    assert coupon(user, (a["id"], "MS", "1")).status_code == 400  # sonucu belli maç kupona eklenemez
    r = set_result(user, b["id"], ft_home=0, ft_away=0, custom=[{"pick": "Korner 9,5 Üst", "won": True}])
    assert r.json()["custom_picks"] == ["Korner 9,5 Üst"]
    assert get()["status"] == "won" and get()["won"] == 2
    for f, sig in (("pdf", b"%PDF"), ("png", b"\x89PNG"), ("jpg", b"\xff\xd8")):
        for res in ("false", "true"):
            e = requests.get(f"{url}/export?format={f}&result={res}", headers=user)
            assert e.status_code == 200 and e.content.startswith(sig)
    requests.delete(f"{API}/matches/{b['id']}/result", headers=user)
    assert get()["status"] == "pending"
    set_result(user, b["id"], void=True)
    assert get()["status"] == "won" and get()["effective_odd"] == 1.85
    assert requests.delete(url, headers=user).status_code == 200
    assert requests.delete(f"{API}/matches/{a['id']}", headers=user).status_code == 200


def test_coupon_validation(user):
    a = add(user)
    assert coupon(user, (a["id"], "MS", "1"), (a["id"], "AU25", "Üst")).status_code == 422  # maç başına tek tahmin
    assert coupon(user, (a["id"], "MS", "2")).status_code == 400  # oranı girilmemiş
    assert coupon(user, *[(str(i), "MS", "1") for i in range(21)]).status_code == 422
    assert coupon(user).status_code == 422 and coupon(user, (a["id"], "MS", "1"), stake=-1).status_code == 422


def test_other_user_cannot_access(user):
    other = new_user()
    a = add(user)
    c = coupon(user, (a["id"], "MS", "1")).json()
    assert requests.get(f"{API}/matches", headers=other).json() == [] == requests.get(f"{API}/coupons", headers=other).json()
    assert requests.put(f"{API}/matches/{a['id']}", headers=other, json=body()).status_code == 404
    assert requests.delete(f"{API}/matches/{a['id']}", headers=other).status_code == 404
    assert set_result(other, a["id"], ft_home=1, ft_away=0).status_code == 404
    assert requests.delete(f"{API}/matches/{a['id']}/result", headers=other).status_code == 404
    assert coupon(other, (a["id"], "MS", "1")).status_code == 404
    assert requests.delete(f"{API}/coupons/{c['id']}", headers=other).status_code == 404
    assert requests.post(f"{API}/coupons/{c['id']}/share", headers=other).status_code == 404
    assert requests.get(f"{API}/coupons/{c['id']}/export", headers=other).status_code == 404


def test_share(user):
    a = add(user)
    c = coupon(user, (a["id"], "MS", "1")).json()
    url = f"{API}/coupons/{c['id']}/share"
    token = requests.post(url, headers=user).json()["share_token"]
    assert requests.post(url, headers=user).json()["share_token"] == token
    s = requests.get(f"{API}/shared/{token}")
    assert s.status_code == 200 and s.json()["selections"][0]["code"] == "1001"
    assert not any(k in s.text for k in ("match_id", "user_id", "share_token", '"id"', "@example.com"))
    assert requests.get(f"{API}/shared/{token}/export?format=png").status_code == 200
    assert requests.get(f"{API}/shared/{token}/export?result=true").status_code == 400
    requests.delete(url, headers=user)
    assert requests.get(f"{API}/shared/{token}").status_code == 404


# ---- Excel ----
def template():
    r = requests.get(f"{API}/matches/import-template")
    assert r.status_code == 200
    return load_workbook(io.BytesIO(r.content))


def upload(h, wb):
    out = wb
    if not isinstance(wb, bytes):
        buf = io.BytesIO()
        wb.save(buf)
        out = buf.getvalue()
    return requests.post(f"{API}/matches/import-excel", headers=h, files={"file": ("maclar.xlsx", out)})


def fill(wb, *rows):
    ws = wb["Maçlar"]
    col = {c.value: c.column for c in ws[1]}
    for i, row in enumerate(rows, 2):
        for k, v in row.items():
            ws.cell(i, col[k]).value = v
    return wb


def xl(code, **kw):
    return {"Kupon Kodu": code, "Ev Sahibi": "A", "Deplasman": "B", "Tarih": "26.12.2026", **kw}


def test_excel_template_and_import(user):
    wb = template()
    heads = [c.value for c in wb["Maçlar"][1]]
    assert len(set(heads)) == len(heads) and all(t in heads for _, _, t in odd_columns(MARKETS))
    assert upload(user, wb).status_code == 400  # boş şablon: maç satırı yok (örnek içe aktarılmaz)
    every_odd = {t: 1.5 + i / 100 for i, (_, _, t) in enumerate(odd_columns(MARKETS))}
    r = upload(user, fill(wb, xl(20001, Lig="Test Ligi", Saat=dt.time(19, 30), Tarih=dt.datetime(2026, 12, 26), **every_odd),
                          xl("20002", Saat="21:45", **{"MS 1": "1,85", "Diğer 1 Tahmin": "Korner 9,5 Üst", "Diğer 1 Oran": 1.6})))
    assert r.status_code == 200, r.text
    assert (r.json()["added"], r.json()["errors"], r.json()["unknown_columns"]) == (2, [], [])
    a, b = sorted(requests.get(f"{API}/matches", headers=user).json(), key=lambda m: m["code"])
    assert (a["code"], a["league"], a["match_date"], a["match_time"]) == ("20001", "Test Ligi", "2026-12-26", "19:30")
    assert {(p["market"], p["pick"]): p["odd"] for p in a["predictions"]} == {(m, p): round(every_odd[t], 2) for m, p, t in odd_columns(MARKETS)}
    assert b["match_time"] == "21:45" and [(p["market"], p["pick"], p["odd"]) for p in b["predictions"]] == [("MS", "1", 1.85), ("DIGER", "Korner 9,5 Üst", 1.6)]


def test_excel_row_errors(user):
    add(user, "30001")
    rows = [xl(30001), xl("12A"), xl(30002, **{"Ev Sahibi": None}), xl(30003, Tarih="yarın"), xl(30004, Saat="25:00"),
            xl(30005, **{"MS 1": "abc"}), xl(30006, **{"MS 1": dt.datetime(1985, 1, 1)}), xl(30007, **{"MS 1": 0.5}),
            xl(30008, **{"Diğer 2 Oran": 2}), xl(30009, Deplasman="a"), xl(30010, Lig="x" * 61), xl(30011), xl(30011)]
    d = upload(user, fill(template(), *rows)).json()
    assert d["added"] == 1 and d["total"] == len(rows)
    assert [e["line"] for e in d["errors"]] == [*range(2, 13), 14]
    assert all(e["error"] and "should" not in e["error"].lower() for e in d["errors"]), d


def test_excel_file_errors_and_headers(user):
    assert requests.post(f"{API}/matches/import-excel", files={"file": ("a.xlsx", b"x")}).status_code == 401
    assert upload(user, b"excel degil").status_code == 400
    wb = Workbook()
    wb.active.append(["a", "b"])
    assert "Başlık" in upload(user, wb).json()["detail"]
    # Sıra farklı, küçük harfli başlık ve tanınmayan sütun
    wb = Workbook()
    wb.active.append(["tarih", "deplasman", "ev sahibi", "KOD", "ms x", "Hakem"])
    wb.active.append(["2026-12-26", "B", "A", 40001, 3.2, "Test"])
    d = upload(user, wb).json()
    assert d["added"] == 1 and d["unknown_columns"] == ["Hakem"]
    m = requests.get(f"{API}/matches", headers=user).json()[0]
    assert (m["home"], m["away"], m["predictions"][0]["pick"]) == ("A", "B", "X")
