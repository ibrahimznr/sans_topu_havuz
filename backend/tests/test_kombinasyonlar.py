"""Backend tests for Şans Topu kombinasyonlar API."""
import os
import pytest
import requests

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL', 'https://ekos-sans-topu.preview.emergentagent.com').rstrip('/')
API = f"{BASE_URL}/api/kombinasyonlar"


@pytest.fixture(scope="module")
def session():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


# --- Stats ---
def test_stats_basic(session):
    r = session.get(f"{API}/stats", timeout=30)
    assert r.status_code == 200
    data = r.json()
    for k in ["total_combinations", "unique_five_combos", "default_target", "storage"]:
        assert k in data
    assert data["default_target"] == 1030144


# --- Generate (full default count ~1.03M) ---
def test_generate_default(session):
    r = session.post(f"{API}/generate", json={"num_combinations": 1030144, "seed": 42}, timeout=180)
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["generated_count"] == 1030144
    assert data["total_count"] == 1030144
    # verify persisted via stats
    s = session.get(f"{API}/stats").json()
    assert s["total_combinations"] == 1030144
    assert s["generated_at"] is not None


def test_generate_invalid_zero(session):
    r = session.post(f"{API}/generate", json={"num_combinations": 0}, timeout=15)
    assert r.status_code == 400


def test_generate_exceeds_max(session):
    r = session.post(f"{API}/generate", json={"num_combinations": 10_000_000}, timeout=15)
    assert r.status_code == 400


# --- Combination by index ---
def test_combination_valid_index(session):
    r = session.get(f"{API}/combination/1", timeout=15)
    assert r.status_code == 200
    data = r.json()
    assert data["index"] == 1
    assert len(data["main_numbers"]) == 5
    assert 1 <= data["bonus_number"] <= 14
    assert "+" in data["formatted"]


def test_combination_out_of_range(session):
    r = session.get(f"{API}/combination/999999999", timeout=15)
    assert r.status_code == 404


# --- Filter ---
def test_filter_wrong_count(session):
    r = session.post(f"{API}/filter", json={"main_numbers": [1, 2, 3]}, timeout=15)
    assert r.status_code == 200
    data = r.json()
    assert data["found"] is False
    assert "5" in data["message"]


def test_filter_duplicates(session):
    r = session.post(f"{API}/filter", json={"main_numbers": [1, 1, 2, 3, 4]}, timeout=15)
    assert r.status_code == 200
    assert r.json()["found"] is False


def test_filter_out_of_range_main(session):
    r = session.post(f"{API}/filter", json={"main_numbers": [1, 2, 3, 4, 99]}, timeout=15)
    assert r.json()["found"] is False


def test_filter_invalid_bonus(session):
    r = session.post(f"{API}/filter", json={"main_numbers": [1, 2, 3, 4, 5], "bonus_number": 99}, timeout=15)
    assert r.json()["found"] is False


def test_filter_main_only_finds_14(session):
    # For full generation, every unique 5-set that was picked will exist with multiple bonuses.
    # Use a known combination by fetching first one.
    first = session.get(f"{API}/combination/1").json()
    r = session.post(f"{API}/filter", json={"main_numbers": first["main_numbers"]}, timeout=30)
    assert r.status_code == 200
    data = r.json()
    assert data["found"] is True
    assert data["total_found"] >= 1


def test_filter_with_bonus_exact(session):
    first = session.get(f"{API}/combination/1").json()
    r = session.post(f"{API}/filter", json={
        "main_numbers": first["main_numbers"],
        "bonus_number": first["bonus_number"]
    }, timeout=30)
    data = r.json()
    assert data["found"] is True
    assert data["total_found"] >= 1


# --- Sample ---
def test_sample_default(session):
    r = session.get(f"{API}/sample?count=5", timeout=15)
    assert r.status_code == 200
    data = r.json()
    assert len(data) == 5
    for item in data:
        assert len(item["main_numbers"]) == 5


# --- Export excel ---
def test_export_excel(session):
    r = session.get(f"{API}/export-excel", timeout=120)
    assert r.status_code == 200
    assert "spreadsheetml" in r.headers.get("content-type", "")
    assert len(r.content) > 1000


# --- Clear and regenerate (last) ---
def test_zz_clear_and_regenerate(session):
    r = session.post(f"{API}/clear", timeout=30)
    assert r.status_code == 200
    assert session.get(f"{API}/stats").json()["total_combinations"] == 0
    # regenerate so UI tests have data
    r = session.post(f"{API}/generate", json={"num_combinations": 1030144, "seed": 1}, timeout=180)
    assert r.status_code == 200
    assert session.get(f"{API}/stats").json()["total_combinations"] == 1030144
