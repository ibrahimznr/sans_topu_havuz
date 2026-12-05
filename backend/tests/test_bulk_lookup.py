"""Tests for POST /api/kombinasyonlar/bulk-lookup and /bulk-lookup/export-excel, plus /api/draws/export-excel."""
import io
import os
import pytest
import requests
from openpyxl import load_workbook

BASE = os.environ.get("REACT_APP_BACKEND_URL", "https://ekos-sans-topu.preview.emergentagent.com").rstrip("/")
KOMBO = f"{BASE}/api/kombinasyonlar"
DRAWS = f"{BASE}/api/draws"


@pytest.fixture(scope="module")
def pool_ready():
    s = requests.get(f"{KOMBO}/stats", timeout=30).json()
    total = s.get("total_combinations", 0)
    if total != 278256:
        r = requests.post(f"{KOMBO}/generate", json={"num_combinations": 278256}, timeout=180)
        assert r.status_code == 200, r.text
        s = requests.get(f"{KOMBO}/stats", timeout=30).json()
        total = s["total_combinations"]
    assert total == 278256
    return total


# ---------- bulk-lookup ----------
class TestBulkLookup:
    def test_empty_ids_422(self, pool_ready):
        r = requests.post(f"{KOMBO}/bulk-lookup", json={"ids": []})
        assert r.status_code == 422

    def test_basic_order_and_consistency(self, pool_ready):
        ids = [1, 100, 50000, 278256, 999999, 278257, 2]
        r = requests.post(f"{KOMBO}/bulk-lookup", json={"ids": ids})
        assert r.status_code == 200
        d = r.json()
        assert d["total_requested"] == 7
        assert d["found_count"] == 5
        assert d["not_found"] == [999999, 278257]
        # results in input order (only valid ones)
        assert [x["index"] for x in d["results"]] == [1, 100, 50000, 278256, 2]
        # freq arrays sized correctly
        assert len(d["main_freq"]) == 34
        assert len(d["bonus_freq"]) == 14
        # frequencies match sum of found rows
        total_main = sum(d["main_freq"])
        total_bonus = sum(d["bonus_freq"])
        assert total_main == 5 * 5
        assert total_bonus == 5
        # Each result consistent with GET /combination/{id}
        for row in d["results"]:
            g = requests.get(f"{KOMBO}/combination/{row['index']}").json()
            assert g["main_numbers"] == row["main_numbers"]
            assert g["bonus_number"] == row["bonus_number"]
            assert g["formatted"] == row["formatted"]

    def test_duplicates_preserved_in_results(self, pool_ready):
        # bulk endpoint should return results per input id (duplicates allowed)
        r = requests.post(f"{KOMBO}/bulk-lookup", json={"ids": [1, 1, 2]})
        assert r.status_code == 200
        d = r.json()
        assert [x["index"] for x in d["results"]] == [1, 1, 2]
        assert d["found_count"] == 3


# ---------- bulk excel ----------
class TestBulkExcel:
    def test_excel_download_with_missing(self, pool_ready):
        ids = [1, 2, 999999]
        r = requests.post(f"{KOMBO}/bulk-lookup/export-excel", json={"ids": ids})
        assert r.status_code == 200
        assert "spreadsheetml" in r.headers.get("content-type", "")
        wb = load_workbook(io.BytesIO(r.content), read_only=True)
        assert "Toplu Sorgu" in wb.sheetnames
        assert "Bulunamayanlar" in wb.sheetnames
        ws = wb["Toplu Sorgu"]
        rows = list(ws.iter_rows(values_only=True))
        assert rows[0] == ("Sorgu Sırası", "ID", "Sayı 1", "Sayı 2", "Sayı 3", "Sayı 4", "Sayı 5", "Artı", "Format")
        # 2 data rows (ids 1 and 2 found)
        assert len(rows) == 3
        assert rows[1][0] == 1 and rows[1][1] == 1
        assert rows[2][0] == 2 and rows[2][1] == 2
        nf = wb["Bulunamayanlar"]
        nf_rows = list(nf.iter_rows(values_only=True))
        assert nf_rows[0] == ("ID",)
        assert nf_rows[1][0] == 999999

    def test_excel_no_missing_sheet_when_all_found(self, pool_ready):
        r = requests.post(f"{KOMBO}/bulk-lookup/export-excel", json={"ids": [1, 2, 3]})
        assert r.status_code == 200
        wb = load_workbook(io.BytesIO(r.content), read_only=True)
        assert "Toplu Sorgu" in wb.sheetnames
        assert "Bulunamayanlar" not in wb.sheetnames


# ---------- draws export excel ----------
class TestDrawsExcel:
    def test_draws_excel_200(self):
        # ensure at least one draw exists; don't delete existing ones
        existing = requests.get(f"{DRAWS}/").json()
        created_id = None
        if not existing:
            r = requests.post(f"{DRAWS}/", json={"main_numbers": [1, 2, 3, 4, 5], "bonus_number": 1,
                                                 "draw_date": "2026-01-15"})
            assert r.status_code in (200, 201)
            created_id = r.json()["id"]
        try:
            r = requests.get(f"{DRAWS}/export-excel")
            assert r.status_code == 200
            assert "spreadsheetml" in r.headers.get("content-type", "")
            wb = load_workbook(io.BytesIO(r.content), read_only=True)
            assert "Çekilişler" in wb.sheetnames
            assert "Sayı Frekansları" in wb.sheetnames
        finally:
            if created_id:
                requests.delete(f"{DRAWS}/{created_id}")
