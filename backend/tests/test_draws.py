"""Tests for /api/draws endpoints."""
import os
import uuid
import pytest
import requests

BASE = os.environ.get("REACT_APP_BACKEND_URL", "http://localhost:8002").rstrip("/")
API = f"{BASE}/api/draws"


@pytest.fixture(scope="module")
def client():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


@pytest.fixture
def cleanup_ids():
    ids = []
    yield ids
    for i in ids:
        try:
            requests.delete(f"{API}/{i}", timeout=10)
        except Exception:
            pass


# ---- validation ----
def test_invalid_main_count(client):
    r = client.post(API, json={"main_numbers": [1, 2, 3, 4], "bonus_number": 5})
    assert r.status_code == 422

def test_invalid_main_range(client):
    r = client.post(API, json={"main_numbers": [0, 2, 3, 4, 5], "bonus_number": 5})
    assert r.status_code == 422

def test_invalid_bonus(client):
    r = client.post(API, json={"main_numbers": [1, 2, 3, 4, 5], "bonus_number": 15})
    assert r.status_code == 422

def test_duplicate_main(client):
    r = client.post(API, json={"main_numbers": [1, 1, 2, 3, 4], "bonus_number": 5})
    assert r.status_code == 422


# ---- CRUD + match ----
def test_create_sorts_main_and_match(client, cleanup_ids):
    r = client.post(API, json={"draw_date": None, "main_numbers": [34, 5, 12, 23, 27], "bonus_number": 7})
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["main_numbers"] == [5, 12, 23, 27, 34]
    assert "id" in data
    cleanup_ids.append(data["id"])


def test_duplicate_draw_rejected(client, cleanup_ids):
    payload = {"draw_date": "2026-07-01", "main_numbers": [2, 4, 6, 8, 10], "bonus_number": 3}
    r1 = client.post(API, json=payload)
    assert r1.status_code == 200
    cleanup_ids.append(r1.json()["id"])
    r2 = client.post(API, json=payload)
    assert r2.status_code == 400
    assert "zaten" in r2.json()["detail"]


def test_list_contains_match_fields(client):
    r = client.get(API)
    assert r.status_code == 200
    arr = r.json()
    assert isinstance(arr, list) and len(arr) >= 3
    first = arr[0]
    m = first["match"]
    assert m["pool_size"] == 278256
    assert m["exact_id"] is not None
    tier_counts = {t["hits"]: t["count"] for t in m["tiers"]}
    assert tier_counts == {5: 1, 4: 145, 3: 4060, 2: 36540}


def test_exact_id_consistency(client):
    """exact_id from /draws matches GET /api/kombinasyonlar/combination/{id}'s main_numbers."""
    arr = client.get(API).json()
    for d in arr[:3]:
        eid = d["match"]["exact_id"]
        c = client.get(f"{BASE}/api/kombinasyonlar/combination/{eid}")
        assert c.status_code == 200
        assert c.json()["main_numbers"] == d["main_numbers"]


def test_matches_detail(client):
    arr = client.get(API).json()
    did = arr[0]["id"]
    r = client.get(f"{API}/{did}/matches")
    assert r.status_code == 200
    d = r.json()
    assert len(d["four_matches"]) == 145
    for fm in d["four_matches"][:3]:
        assert "id" in fm and "main_numbers" in fm
    assert "in_id_batches" in d


def test_matches_404(client):
    r = client.get(f"{API}/{uuid.uuid4()}/matches")
    assert r.status_code == 404


def test_delete_404(client):
    r = client.delete(f"{API}/{uuid.uuid4()}")
    assert r.status_code == 404


def test_create_then_delete(client):
    r = client.post(API, json={"draw_date": "2026-07-15", "main_numbers": [1, 2, 3, 4, 5], "bonus_number": 1})
    assert r.status_code == 200
    did = r.json()["id"]
    d = client.delete(f"{API}/{did}")
    assert d.status_code == 200 and d.json()["deleted"] is True
    # verify not in list
    arr = client.get(API).json()
    assert all(x["id"] != did for x in arr)


# ---- bulk ----
def test_bulk_parse_various_formats(client, cleanup_ids):
    text = (
        "01.07.2026 5,12,23,27,34+9\n"
        "2026-07-02 3 9 14 22 31 4\n"
        "6 11 17 22 28 7\n"
        "bad line\n"
        "1,2,3,4+5\n"  # only 5 numbers
    )
    r = client.post(f"{API}/bulk", json={"text": text})
    assert r.status_code == 200
    data = r.json()
    assert data["added"] == 3
    assert len(data["errors"]) == 2
    # register for cleanup
    arr = client.get(API).json()
    for d in arr:
        if d["draw_date"] in ("2026-07-01", "2026-07-02", None) and d["main_numbers"] in (
            [5, 12, 23, 27, 34], [3, 9, 14, 22, 31], [6, 11, 17, 22, 28]
        ):
            cleanup_ids.append(d["id"])


# ---- stats ----
def test_stats_summary(client):
    r = client.get(f"{API}/stats/summary")
    assert r.status_code == 200
    s = r.json()
    assert s["total_draws"] >= 3
    assert len(s["main"]) == 34
    assert len(s["bonus"]) == 14
    total_main_count = sum(x["count"] for x in s["main"])
    assert total_main_count == 5 * s["total_draws"]
    total_bonus_count = sum(x["count"] for x in s["bonus"])
    assert total_bonus_count == s["total_draws"]
    assert len(s["most_frequent"]) == 5
    assert len(s["least_frequent"]) == 5
    assert s["pool_exact_hits"] >= 3  # the 3 seed draws exist in the pool of 278256
    assert s["avg_sum"] is not None


def test_latest_draw_is_newest_by_date(cleanup_ids):
    """Son çekiliş: en büyük tarihli kayıt (kupon kutusundaki Sonuç sekmesi bunu kullanır)."""
    a = requests.post(API, json={"draw_date": "2099-01-01", "main_numbers": [1, 2, 3, 4, 5], "bonus_number": 1}, timeout=10).json()
    b = requests.post(API, json={"draw_date": "2099-01-08", "main_numbers": [6, 12, 18, 26, 31], "bonus_number": 8}, timeout=10).json()
    cleanup_ids.extend([a["id"], b["id"]])
    r = requests.get(f"{API}/latest", timeout=10)
    assert r.status_code == 200
    d = r.json()
    assert d["id"] == b["id"] and d["main_numbers"] == [6, 12, 18, 26, 31] and d["bonus_number"] == 8
    brief = requests.get(f"{API}/brief", timeout=10).json()  # kuponun kendi çekilişi buradan seçilir
    assert [x["id"] for x in brief[:2]] == [b["id"], a["id"]]
    assert set(brief[0]) == {"id", "draw_date", "main_numbers", "bonus_number"}
