"""/api/auth ve /api/coupons entegrasyon testleri (çalışan backend gerekir).

Test hesapları çalışma anında rastgele üretilir (@example.com) ve test sonunda Mongo'dan silinir.
"""
import os
import secrets
import uuid

import pytest
import requests
from dotenv import load_dotenv
from pymongo import MongoClient

load_dotenv(os.path.join(os.path.dirname(__file__), "..", ".env"))
BASE = os.environ.get("REACT_APP_BACKEND_URL", "http://localhost:8002").rstrip("/")
AUTH, COUPONS = f"{BASE}/api/auth", f"{BASE}/api/coupons"
COL = {"main_numbers": [34, 5, 12, 23, 27], "bonus_number": 8}


@pytest.fixture(scope="module")
def mongo():
    db = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
    yield db
    ids = [u["id"] for u in db.users.find({"email": {"$regex": r"^test-kupon-.*@example\.com$"}}, {"id": 1})]
    db.coupons.delete_many({"user_id": {"$in": ids}})
    db.users.delete_many({"id": {"$in": ids}})


def new_user(mongo):
    email = f"test-kupon-{uuid.uuid4().hex[:10]}@example.com"
    password = secrets.token_urlsafe(12)
    r = requests.post(f"{AUTH}/register", json={"email": email, "password": password}, timeout=10)
    assert r.status_code == 200, r.text
    data = r.json()
    return {"email": email, "password": password, "h": {"Authorization": f"Bearer {data['token']}"}, "id": data["user"]["id"]}


def test_register_login_me(mongo):
    u = new_user(mongo)
    assert requests.post(f"{AUTH}/register", json={"email": u["email"].upper(), "password": u["password"]}).status_code == 400
    r = requests.post(f"{AUTH}/login", json={"email": u["email"], "password": u["password"]})
    assert r.status_code == 200 and r.json()["user"]["email"] == u["email"]
    assert requests.post(f"{AUTH}/login", json={"email": u["email"], "password": "yanlis-sifre"}).status_code == 401
    me = requests.get(f"{AUTH}/me", headers=u["h"])
    assert me.status_code == 200 and "password_hash" not in me.json()
    assert requests.get(f"{AUTH}/me", headers={"Authorization": "Bearer bozuk"}).status_code == 401


def test_coupons_require_login():
    assert requests.get(COUPONS).status_code == 401
    assert requests.post(COUPONS, json={"columns": [COL]}).status_code == 401


def test_coupon_crud_and_no_ids(mongo):
    u = new_user(mongo)
    r = requests.post(COUPONS, headers=u["h"], json={"name": "Hafta sonu", "columns": [COL, COL, {"main_numbers": [1, 2, 3, 4, 5], "bonus_number": 1}]})
    assert r.status_code == 200, r.text
    c = r.json()
    assert c["status"] == "taslak" and c["name"] == "Hafta sonu" and c["game"] == "sanstopu"
    assert c["columns"] == [{"main_numbers": [5, 12, 23, 27, 34], "bonus_number": 8}, {"main_numbers": [1, 2, 3, 4, 5], "bonus_number": 1}]

    # Kolonda ID gönderilirse reddedilir ve hiçbir yerde saklanmaz
    bad = requests.post(COUPONS, headers=u["h"], json={"columns": [{**COL, "index": 37707}]})
    assert bad.status_code == 422
    stored = mongo.coupons.find_one({"id": c["id"]}, {"_id": 0})
    assert set(stored["columns"][0]) == {"main_numbers", "bonus_number"}

    upd = requests.put(f"{COUPONS}/{c['id']}", headers=u["h"], json={"columns": [COL]})
    assert upd.status_code == 200 and len(upd.json()["columns"]) == 1 and upd.json()["name"] == "Hafta sonu"
    assert [x["id"] for x in requests.get(COUPONS, headers=u["h"]).json()] == [c["id"]]
    assert requests.delete(f"{COUPONS}/{c['id']}", headers=u["h"]).status_code == 200
    assert requests.get(COUPONS, headers=u["h"]).json() == []


def test_coupon_validation(mongo):
    u = new_user(mongo)
    for col in ({"main_numbers": [1, 2, 3, 4, 40], "bonus_number": 1},
                {"main_numbers": [1, 1, 3, 4, 5], "bonus_number": 1},
                {"main_numbers": [1, 2, 3, 4, 5], "bonus_number": 15}):
        assert requests.post(COUPONS, headers=u["h"], json={"columns": [col]}).status_code == 422
    assert requests.post(COUPONS, headers=u["h"], json={"columns": []}).status_code == 422


def test_coupons_isolated_between_users(mongo):
    a, b = new_user(mongo), new_user(mongo)
    c = requests.post(COUPONS, headers=a["h"], json={"columns": [COL]}).json()
    assert requests.get(COUPONS, headers=b["h"]).json() == []
    assert requests.put(f"{COUPONS}/{c['id']}", headers=b["h"], json={"columns": [COL]}).status_code == 404
    assert requests.delete(f"{COUPONS}/{c['id']}", headers=b["h"]).status_code == 404
    assert len(requests.get(COUPONS, headers=a["h"]).json()) == 1


MAGIC = {"pdf": b"%PDF", "png": b"\x89PNG", "jpg": b"\xff\xd8\xff"}
CTYPE = {"pdf": "application/pdf", "png": "image/png", "jpg": "image/jpeg"}


def test_export_saved_coupon(mongo):
    a, b = new_user(mongo), new_user(mongo)
    c = requests.post(COUPONS, headers=a["h"], json={"name": "Dışa aktarım", "columns": [COL, {"main_numbers": [1, 2, 3, 4, 5], "bonus_number": 1}]}).json()
    for fmt in ("pdf", "png", "jpg"):
        r = requests.get(f"{COUPONS}/{c['id']}/export", headers=a["h"], params={"format": fmt})
        assert r.status_code == 200, r.text
        assert r.headers["content-type"].startswith(CTYPE[fmt]) and r.content.startswith(MAGIC[fmt])
        assert f".{fmt}" in r.headers["content-disposition"]
    assert requests.get(f"{COUPONS}/{c['id']}/export", headers=a["h"], params={"format": "gif"}).status_code == 422
    assert requests.get(f"{COUPONS}/{c['id']}/export", headers=b["h"], params={"format": "pdf"}).status_code == 404
    assert requests.get(f"{COUPONS}/{c['id']}/export", params={"format": "pdf"}).status_code == 401


def test_export_unsaved_coupon_stores_nothing(mongo):
    u = new_user(mongo)
    full = [{"main_numbers": [n, n + 1, n + 2, n + 3, n + 4], "bonus_number": 1 + n % 14} for n in range(1, 21)]
    r = requests.post(f"{COUPONS}/export", headers=u["h"], params={"format": "pdf"}, json={"columns": full})
    assert r.status_code == 200 and r.content.startswith(b"%PDF")
    assert b"/Count 1" in r.content  # 20 kolon (üst sınır) tek A4 sayfası
    assert mongo.coupons.count_documents({"user_id": u["id"]}) == 0
    assert requests.post(f"{COUPONS}/export", headers=u["h"], params={"format": "png"}, json={"columns": [{**COL, "index": 5}]}).status_code == 422


def test_coupon_column_limit(mongo):
    u = new_user(mongo)
    cols = [{"main_numbers": [n, n + 1, n + 2, n + 3, n + 4], "bonus_number": 1 + n % 14} for n in range(1, 22)]
    assert requests.post(COUPONS, headers=u["h"], json={"columns": cols[:20]}).status_code == 200
    assert requests.post(COUPONS, headers=u["h"], json={"columns": cols}).status_code == 422
    assert requests.post(f"{COUPONS}/export", headers=u["h"], params={"format": "pdf"}, json={"columns": cols}).status_code == 422


def test_result_export(mongo):
    """Sonuç sekmesi dışa aktarımı: verilen çekilişe (draw_id) göre, üç biçimde; hiçbir şey saklanmaz."""
    u = new_user(mongo)
    d = requests.post(f"{BASE}/api/draws", json={"draw_date": "2099-02-02", "main_numbers": [5, 12, 23, 27, 34], "bonus_number": 8}).json()
    try:
        body = {"name": "Sonuç testi", "columns": [COL, {"main_numbers": [1, 2, 3, 4, 5], "bonus_number": 1}], "draw_id": d["id"]}
        for fmt in ("pdf", "png", "jpg"):
            r = requests.post(f"{COUPONS}/result-export", headers=u["h"], params={"format": fmt}, json=body)
            assert r.status_code == 200, r.text
            assert r.headers["content-type"].startswith(CTYPE[fmt]) and r.content.startswith(MAGIC[fmt])
            assert "_sonuc." in r.headers["content-disposition"]
        # draw_id verilmezse en son tarihli çekiliş (2099) kullanılır
        latest = requests.post(f"{COUPONS}/result-export", headers=u["h"], params={"format": "png"}, json={"columns": [COL]})
        assert latest.status_code == 200
        assert requests.post(f"{COUPONS}/result-export", params={"format": "pdf"}, json=body).status_code == 401
        assert requests.post(f"{COUPONS}/result-export", headers=u["h"], params={"format": "pdf"},
                             json={**body, "columns": [{**COL, "index": 3}]}).status_code == 422
        assert mongo.coupons.count_documents({"user_id": u["id"]}) == 0
    finally:
        requests.delete(f"{BASE}/api/draws/{d['id']}")


def test_share_link_read_only(mongo):
    """Paylaşım: sahibi bağlantı oluşturur; bağlantıyı bilen herkes girişsiz yalnızca okur; kaldırılınca 404."""
    owner, other = new_user(mongo), new_user(mongo)
    c = requests.post(COUPONS, headers=owner["h"], json={"name": "Paylaşılan", "columns": [COL]}).json()
    assert c["share_token"] is None

    # Başkası ve girişsiz kullanıcı paylaşım açamaz
    assert requests.post(f"{COUPONS}/{c['id']}/share", headers=other["h"]).status_code == 404
    assert requests.post(f"{COUPONS}/{c['id']}/share").status_code == 401

    r = requests.post(f"{COUPONS}/{c['id']}/share", headers=owner["h"])
    assert r.status_code == 200
    token = r.json()["share_token"]
    assert len(token) >= 24
    assert requests.post(f"{COUPONS}/{c['id']}/share", headers=owner["h"]).json()["share_token"] == token  # aynı bağlantı
    assert requests.get(COUPONS, headers=owner["h"]).json()[0]["share_token"] == token

    # Girişsiz okuma: yalnızca ad, durum, kolonlar, tarih; sahibi / id yok
    pub = requests.get(f"{COUPONS}/shared/{token}")
    assert pub.status_code == 200
    body = pub.json()
    assert set(body) == {"name", "game", "status", "columns", "updated_at"} and body["game"] == "sanstopu"
    assert body["name"] == "Paylaşılan" and body["columns"] == [{"main_numbers": [5, 12, 23, 27, 34], "bonus_number": 8}]
    assert owner["email"] not in pub.text and owner["id"] not in pub.text and c["id"] not in pub.text

    # Salt okunur: paylaşım bağlantısıyla değiştirilemez / silinemez
    assert requests.put(f"{COUPONS}/shared/{token}", json={"columns": [COL]}).status_code in (401, 404, 405)
    assert requests.delete(f"{COUPONS}/shared/{token}").status_code in (401, 404, 405)

    # Girişsiz dışa aktarma (kupon ve sonuç)
    for path in ("export", "result-export"):
        e = requests.get(f"{COUPONS}/shared/{token}/{path}", params={"format": "png"})
        assert e.status_code in (200, 400), e.text  # 400: hiç çekiliş yoksa sonuç üretilemez
        if path == "export":
            assert e.status_code == 200 and e.content.startswith(MAGIC["png"])

    # Sahibi güncelleyince bağlantı güncel hali gösterir
    requests.put(f"{COUPONS}/{c['id']}", headers=owner["h"], json={"columns": [COL, {"main_numbers": [1, 2, 3, 4, 5], "bonus_number": 1}]})
    assert len(requests.get(f"{COUPONS}/shared/{token}").json()["columns"]) == 2

    # Başkası kaldıramaz; sahibi kaldırınca bağlantı ölür
    assert requests.delete(f"{COUPONS}/{c['id']}/share", headers=other["h"]).status_code == 404
    assert requests.delete(f"{COUPONS}/{c['id']}/share", headers=owner["h"]).status_code == 200
    assert requests.get(f"{COUPONS}/shared/{token}").status_code == 404
    assert requests.get(f"{COUPONS}/shared/{token}/export", params={"format": "pdf"}).status_code == 404

    # Yeniden paylaşım yeni bağlantı üretir; kupon silinince bağlantı da ölür
    token2 = requests.post(f"{COUPONS}/{c['id']}/share", headers=owner["h"]).json()["share_token"]
    assert token2 != token
    requests.delete(f"{COUPONS}/{c['id']}", headers=owner["h"])
    assert requests.get(f"{COUPONS}/shared/{token2}").status_code == 404


SL_COL = {"main_numbers": [59, 3, 17, 25, 38, 44]}


def test_superloto_coupon_crud_and_validation(mongo):
    """Süper Loto kuponu: 6 sayı (1-60), artı top yok; oyunlar birbirinin kolonunu kabul etmez."""
    u = new_user(mongo)
    r = requests.post(COUPONS, headers=u["h"], json={"name": "Süper", "game": "superloto", "columns": [SL_COL, SL_COL]})
    assert r.status_code == 200, r.text
    c = r.json()
    assert c["game"] == "superloto" and c["columns"] == [{"main_numbers": [3, 17, 25, 38, 44, 59]}]
    stored = mongo.coupons.find_one({"id": c["id"]}, {"_id": 0})
    assert stored["game"] == "superloto" and set(stored["columns"][0]) == {"main_numbers"}

    bad = [
        {"game": "superloto", "columns": [{"main_numbers": [1, 2, 3, 4, 5, 61]}]},           # aralık dışı
        {"game": "superloto", "columns": [{"main_numbers": [1, 2, 3, 4, 5, 5]}]},            # tekrar
        {"game": "superloto", "columns": [{"main_numbers": [1, 2, 3, 4, 5, 6], "bonus_number": 3}]},  # artı top yok
        {"game": "superloto", "columns": [COL]},                                             # Şans Topu kolonu
        {"game": "sanstopu", "columns": [SL_COL]},                                           # Süper Loto kolonu
        {"game": "sanstopu", "columns": [{"main_numbers": [1, 2, 3, 4, 5]}]},                # artı top eksik
        {"game": "sayisal", "columns": [SL_COL]},                                            # bilinmeyen oyun
        {"game": "superloto", "columns": [{**SL_COL, "index": 12}]},                         # ID gönderilemez
    ]
    for body in bad:
        assert requests.post(COUPONS, headers=u["h"], json=body).status_code == 422, body

    upd = requests.put(f"{COUPONS}/{c['id']}", headers=u["h"], json={"game": "superloto", "columns": [SL_COL, {"main_numbers": [1, 2, 3, 4, 5, 6]}]})
    assert upd.status_code == 200 and len(upd.json()["columns"]) == 2 and upd.json()["game"] == "superloto"
    for fmt in ("pdf", "png", "jpg"):
        e = requests.get(f"{COUPONS}/{c['id']}/export", headers=u["h"], params={"format": fmt})
        assert e.status_code == 200 and e.content.startswith(MAGIC[fmt])

    # Paylaşılan Süper Loto kuponu oyununu da gösterir
    token = requests.post(f"{COUPONS}/{c['id']}/share", headers=u["h"]).json()["share_token"]
    assert requests.get(f"{COUPONS}/shared/{token}").json()["game"] == "superloto"


def test_superloto_result_export_uses_superloto_draws(mongo):
    u = new_user(mongo)
    d = requests.post(f"{BASE}/api/superloto/draws", json={"draw_date": "2099-03-03", "main_numbers": [3, 17, 25, 38, 44, 60]}).json()
    try:
        body = {"name": "SL sonuç", "game": "superloto", "columns": [SL_COL], "draw_id": d["id"]}
        for fmt in ("pdf", "png", "jpg"):
            r = requests.post(f"{COUPONS}/result-export", headers=u["h"], params={"format": fmt}, json=body)
            assert r.status_code == 200, r.text
            assert r.content.startswith(MAGIC[fmt]) and "_sonuc." in r.headers["content-disposition"]
        # Şans Topu çekilişinin id'si Süper Loto kuponunda geçmez: en son Süper Loto çekilişi (2099) kullanılır
        latest = requests.post(f"{COUPONS}/result-export", headers=u["h"], params={"format": "png"},
                               json={**body, "draw_id": "yok-boyle-bir-id"})
        assert latest.status_code == 200
        assert mongo.coupons.count_documents({"user_id": u["id"]}) == 0
    finally:
        requests.delete(f"{BASE}/api/superloto/draws/{d['id']}")
