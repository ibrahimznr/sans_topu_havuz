"""Süper Loto havuzu: sıra numarası dönüşümleri (doğrudan) ve API (çalışan backend'e HTTP).

API testleri havuzu değiştirmez: havuz varsa üstünde okuma testleri yapılır, yoksa atlanır.
Havuzu silip yeniden üreten test yalnızca SUPERLOTO_TEST_GENERATE=1 ile çalışır (ID'ler değişir!).
"""
import io
import os
import random
import sys
from pathlib import Path

import numpy as np
import pytest
import requests
from openpyxl import load_workbook

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import superloto as sl  # noqa: E402

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "http://localhost:8002").rstrip("/")
API = f"{BASE_URL}/api/superloto"


# --- Sıra numarası (colex) ---
def test_total_is_c_60_6():
    assert sl.TOTAL == 50063860


def test_rank_bounds():
    assert sl.unrank(0) == [1, 2, 3, 4, 5, 6]
    assert sl.unrank(sl.TOTAL - 1) == [55, 56, 57, 58, 59, 60]
    assert sl.rank([60, 59, 58, 57, 56, 55]) == sl.TOTAL - 1  # sıra önemsiz


def test_rank_unrank_roundtrip():
    rnd = random.Random(7)
    for _ in range(3000):
        c = sorted(rnd.sample(range(1, 61), 6))
        assert sl.unrank(sl.rank(c)) == c


def test_unrank_many_matches_scalar():
    r = np.random.default_rng(3).integers(0, sl.TOTAL, 4000)
    rows = sl.unrank_many(r)
    assert all(list(row) == sl.unrank(int(x)) for x, row in zip(r, rows))


def test_pool_is_permutation_small_part():
    # Tam havuz pahalı; küçük bir parça: her sıra numarası en fazla bir kez, aralık içinde
    p = sl.generate_pool(200000, 11)
    assert p.dtype == np.uint32 and p.size == 200000
    assert np.unique(p).size == p.size and int(p.max()) < sl.TOTAL


# --- API ---
@pytest.fixture(scope="module")
def stats():
    r = requests.get(f"{API}/stats", timeout=30)
    assert r.status_code == 200
    return r.json()


@pytest.fixture(scope="module")
def pool_total(stats):
    if not stats["total_combinations"]:
        pytest.skip("Süper Loto havuzu boş (uygulamada '50.063.860 Benzersiz Üret')")
    return stats["total_combinations"]


def test_stats_shape(stats):
    assert stats["max_combinations"] == sl.TOTAL
    assert stats["unique_six_combos"] == stats["total_combinations"]
    assert stats["storage"] == "mongodb"


@pytest.mark.parametrize("nums, msg", [
    ([1, 2, 3, 4, 5], "Tam olarak 6"),
    ([1, 2, 3, 4, 5, 61], "1-60"),
    ([1, 2, 3, 4, 5, 5], "farklı"),
])
def test_filter_validation(nums, msg, stats):
    if stats["total_combinations"] == 0:
        msg = "Önbellek boş"
    d = requests.post(f"{API}/filter", json={"numbers": nums}, timeout=30).json()
    assert d["found"] is False and msg in d["message"]


def test_generate_limits():
    assert requests.post(f"{API}/generate", json={"num_combinations": 0}, timeout=30).status_code == 400
    assert requests.post(f"{API}/generate", json={"num_combinations": sl.TOTAL + 1}, timeout=30).status_code == 400


def test_combination_bounds(pool_total):
    assert requests.get(f"{API}/combination/0", timeout=30).status_code == 404
    assert requests.get(f"{API}/combination/{pool_total + 1}", timeout=30).status_code == 404
    last = requests.get(f"{API}/combination/{pool_total}", timeout=30).json()
    assert last["index"] == pool_total and len(last["numbers"]) == 6


def test_id_to_combo_to_id(pool_total):
    # ID → altılı → filtre aynı ID'yi bulmalı (her altılı havuzda tam bir kez)
    for idx in random.sample(range(1, pool_total + 1), 5):
        c = requests.get(f"{API}/combination/{idx}", timeout=30).json()
        n = c["numbers"]
        assert n == sorted(n) and len(set(n)) == 6 and all(1 <= x <= 60 for x in n)
        assert c["formatted"] == ",".join(map(str, n))
        f = requests.post(f"{API}/filter", json={"numbers": n[::-1]}, timeout=30).json()
        assert f["found"] and f["total_found"] == 1 and f["results"][0]["index"] == idx


def test_sample(pool_total):
    rows = requests.get(f"{API}/sample", params={"count": 8}, timeout=30).json()
    assert len(rows) == 8
    assert [r["index"] for r in rows] == sorted(r["index"] for r in rows)
    for r in rows:
        assert requests.get(f"{API}/combination/{r['index']}", timeout=30).json()["numbers"] == r["numbers"]


def test_export_excel(pool_total):
    r = requests.get(f"{API}/export-excel", timeout=180)
    assert r.status_code == 200 and r.content[:2] == b"PK"
    ws = load_workbook(io.BytesIO(r.content), read_only=True).active
    rows = ws.iter_rows(values_only=True)
    assert next(rows) == ("Sıra", "Sayı 1", "Sayı 2", "Sayı 3", "Sayı 4", "Sayı 5", "Sayı 6", "Format")
    first = next(rows)
    c = requests.get(f"{API}/combination/1", timeout=30).json()
    assert list(first[1:7]) == c["numbers"] and first[7] == c["formatted"]
    assert 2 + sum(1 for _ in rows) == min(pool_total, sl.EXCEL_MAX_ROWS) + 1  # başlık + ilk satır + kalanlar


def test_bulk_lookup_items_unit():
    pool = np.array([sl.rank([1, 2, 3, 4, 5, 6]), sl.rank([7, 8, 9, 10, 11, 12]), 0], dtype=np.uint32)
    found, missing = sl.bulk_lookup_items(pool, [2, 0, 1, 4, 2])
    assert [f["index"] for f in found] == [2, 1, 2]  # istek sırası, tekrar korunur
    assert found[0]["main_numbers"] == [7, 8, 9, 10, 11, 12] and found[1]["formatted"] == "1,2,3,4,5,6"
    assert missing == [0, 4]


def test_bulk_lookup_validation(stats):
    assert requests.post(f"{API}/bulk-lookup", json={"ids": []}, timeout=30).status_code == 422
    too_many = list(range(1, sl.BULK_MAX + 2))
    assert requests.post(f"{API}/bulk-lookup", json={"ids": too_many}, timeout=60).status_code == 422


def test_bulk_lookup_matches_single(pool_total):
    ids = random.sample(range(1, pool_total + 1), 6) + [pool_total, 0, pool_total + 1]
    r = requests.post(f"{API}/bulk-lookup", json={"ids": ids}, timeout=60)
    assert r.status_code == 200
    d = r.json()
    assert d["total_requested"] == 9 and d["found_count"] == 7 and d["not_found"] == [0, pool_total + 1]
    assert [x["index"] for x in d["results"]] == ids[:7]
    for x in d["results"][:3]:
        assert requests.get(f"{API}/combination/{x['index']}", timeout=30).json()["numbers"] == x["main_numbers"]
    assert len(d["main_freq"]) == 60 and sum(d["main_freq"]) == 7 * 6


def test_bulk_lookup_excel(pool_total):
    ids = [pool_total, 1, 0]
    r = requests.post(f"{API}/bulk-lookup/export-excel", json={"ids": ids}, timeout=60)
    assert r.status_code == 200 and r.content[:2] == b"PK"
    assert "super_loto_toplu_id_sorgu_2.xlsx" in r.headers["content-disposition"]
    wb = load_workbook(io.BytesIO(r.content), read_only=True)
    rows = list(wb["Toplu Sorgu"].iter_rows(values_only=True))
    assert rows[0][:2] == ("Sorgu Sırası", "ID") and rows[0][-1] == "Format" and len(rows) == 3
    last = requests.get(f"{API}/combination/{pool_total}", timeout=30).json()
    assert rows[1][1] == pool_total and list(rows[1][2:8]) == last["numbers"] and rows[1][8] == last["formatted"]
    assert [r[0] for r in wb["Bulunamayanlar"].iter_rows(values_only=True)] == ["ID", 0]


@pytest.mark.skipif(os.environ.get("SUPERLOTO_TEST_GENERATE") != "1",
                    reason="Havuzu yeniden üretir (ID'ler değişir); SUPERLOTO_TEST_GENERATE=1 ile açın")
def test_generate_full_pool_is_deterministic_with_seed():
    r = requests.post(f"{API}/generate", json={"seed": 42}, timeout=600)
    assert r.status_code == 200 and r.json()["total_count"] == sl.TOTAL
    expected = sl.unrank(int(sl.generate_pool(sl.TOTAL, 42)[0]))
    assert requests.get(f"{API}/combination/1", timeout=30).json()["numbers"] == expected
