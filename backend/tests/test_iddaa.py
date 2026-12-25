"""/api/iddaa entegrasyon testleri (çalışan backend gerekir). Hesaplar çalışma anında üretilir, sonda silinir."""
import os
import secrets
import sys
import uuid

import pytest
import requests
from dotenv import load_dotenv
from pymongo import MongoClient

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from iddaa_routes import outcome, summarize  # noqa: E402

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
