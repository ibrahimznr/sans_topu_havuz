"""Backend tests for /api/id-generator endpoints and algorithm accuracy."""
import io
import math
import os

import pytest
import requests

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL', 'http://localhost:8002').rstrip('/')
API = f"{BASE_URL}/api/id-generator"


@pytest.fixture(scope="module")
def session():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


def _gen(session, **kw):
    payload = {
        "min_value": 1, "max_value": 278256, "count": 100,
        "mean_type": "none", "target_mean": None, "distribution": "stochastic",
        **kw,
    }
    return session.post(f"{API}/generate", json=payload, timeout=120)


# --- Basic generation + schema ---
def test_generate_none_basic(session):
    r = _gen(session, mean_type="none", target_mean=None, count=50)
    assert r.status_code == 200, r.text
    d = r.json()
    assert len(d["ids"]) == 50
    assert len(set(d["ids"])) == 50
    assert all(1 <= v <= 278256 for v in d["ids"])
    for k in ["arithmetic", "geometric", "harmonic", "min", "max", "std", "unique"]:
        assert k in d["stats"]
    assert d["stats"]["unique"] is True


# --- Arithmetic exact hit (count*target integer) ---
def test_arithmetic_exact_hit(session):
    r = _gen(session, count=100, mean_type="arithmetic", target_mean=76699)
    assert r.status_code == 200, r.text
    d = r.json()
    assert len(d["ids"]) == 100
    assert len(set(d["ids"])) == 100
    assert d["stats"]["arithmetic"] == pytest.approx(76699, abs=1e-6)
    assert d["warning"] in (None, "")


@pytest.mark.parametrize("dist", ["stochastic", "homogeneous"])
def test_geometric_relative_error(session, dist):
    r = _gen(session, count=100, mean_type="geometric", target_mean=76699, distribution=dist)
    assert r.status_code == 200, r.text
    d = r.json()
    rel = abs(d["stats"]["geometric"] - 76699) / 76699
    assert rel < 1e-6, f"geometric rel err={rel} warning={d.get('warning')}"


@pytest.mark.parametrize("dist", ["stochastic", "homogeneous"])
def test_harmonic_relative_error(session, dist):
    r = _gen(session, count=100, mean_type="harmonic", target_mean=76699, distribution=dist)
    assert r.status_code == 200, r.text
    d = r.json()
    rel = abs(d["stats"]["harmonic"] - 76699) / 76699
    assert rel < 1e-6, f"harmonic rel err={rel}"


# --- Big N accuracy within ~5s wallclock budget ---
def test_geometric_largeN_stochastic(session):
    r = _gen(session, min_value=1, max_value=278256, count=200000,
             mean_type="geometric", target_mean=76699, distribution="stochastic")
    assert r.status_code == 200, r.text
    d = r.json()
    assert len(d["ids"]) == 200000
    assert len(set(d["ids"])) == 200000
    rel = abs(d["stats"]["geometric"] - 76699) / 76699
    assert rel < 1e-6, f"largeN geometric rel err={rel}"


def test_harmonic_largeN_stochastic(session):
    r = _gen(session, min_value=1, max_value=278256, count=250000,
             mean_type="harmonic", target_mean=30000, distribution="stochastic")
    assert r.status_code == 200, r.text
    d = r.json()
    assert len(d["ids"]) == 250000
    rel = abs(d["stats"]["harmonic"] - 30000) / 30000
    assert rel < 1e-6, f"largeN harmonic rel err={rel}"


# --- Distribution behavior ---
def test_homogeneous_sorted(session):
    r = _gen(session, count=50, mean_type="arithmetic", target_mean=100, min_value=1, max_value=1000, distribution="homogeneous")
    assert r.status_code == 200
    ids = r.json()["ids"]
    assert ids == sorted(ids)


def test_stochastic_not_sorted(session):
    r = _gen(session, count=200, mean_type="arithmetic", target_mean=1000, min_value=1, max_value=10000, distribution="stochastic")
    assert r.status_code == 200
    ids = r.json()["ids"]
    assert ids != sorted(ids)


# --- Validation 400s ---
def test_target_outside_range(session):
    r = _gen(session, min_value=1, max_value=100, count=10, mean_type="arithmetic", target_mean=500)
    assert r.status_code == 400


def test_impossible_target(session):
    r = _gen(session, min_value=10, max_value=20, count=5, mean_type="arithmetic", target_mean=19)
    assert r.status_code == 400
    assert "matematiksel olarak imkansız" in r.json()["detail"]


def test_count_exceeds_range(session):
    r = _gen(session, min_value=1, max_value=5, count=10, mean_type="none")
    assert r.status_code == 400


def test_geometric_requires_positive_min(session):
    r = _gen(session, min_value=0, max_value=100, count=10, mean_type="geometric", target_mean=10)
    assert r.status_code == 400


def test_harmonic_requires_positive_min(session):
    r = _gen(session, min_value=-5, max_value=100, count=10, mean_type="harmonic", target_mean=10)
    assert r.status_code == 400


def test_min_greater_than_max(session):
    r = _gen(session, min_value=100, max_value=10, count=5, mean_type="none")
    assert r.status_code == 400


def test_mean_type_none_ignores_target(session):
    # target_mean provided but mean_type=none => should succeed and ignore
    r = _gen(session, min_value=1, max_value=1000, count=20, mean_type="none", target_mean=99999)
    assert r.status_code == 200
    assert r.json()["target_error"] is None


# --- Batches CRUD ---
def test_batches_list_without_ids(session):
    # Create one
    r = _gen(session, count=10, mean_type="none")
    assert r.status_code == 200
    r2 = session.get(f"{API}/batches?limit=5", timeout=30)
    assert r2.status_code == 200
    items = r2.json()
    assert isinstance(items, list) and len(items) >= 1
    for it in items:
        assert "ids" not in it
        assert "id" in it and "stats" in it and "params" in it


def test_batch_get_and_delete(session):
    r = _gen(session, count=15, mean_type="none")
    bid = r.json()["id"]

    g = session.get(f"{API}/batches/{bid}", timeout=15)
    assert g.status_code == 200
    assert len(g.json()["ids"]) == 15

    d = session.delete(f"{API}/batches/{bid}", timeout=15)
    assert d.status_code == 200
    assert d.json()["deleted"] is True

    g2 = session.get(f"{API}/batches/{bid}", timeout=15)
    assert g2.status_code == 404


def test_batch_export_excel(session):
    r = _gen(session, count=20, mean_type="none")
    bid = r.json()["id"]
    x = session.get(f"{API}/batches/{bid}/export-excel", timeout=30)
    assert x.status_code == 200
    assert "spreadsheetml" in x.headers.get("content-type", "")
    assert len(x.content) > 500
    # cleanup
    session.delete(f"{API}/batches/{bid}")
