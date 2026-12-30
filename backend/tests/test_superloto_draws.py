"""Süper Loto çekilişleri API (çalışan backend gerekir).

Testin eklediği çekilişler 2099 tarihlidir ve test sonunda yalnızca kendi eklediği kayıtlar silinir.
Havuza bağlı kontroller Süper Loto havuzu doluysa yapılır; havuz değiştirilmez.
"""
import io
import os
import sys
from pathlib import Path

import pytest
import requests
from openpyxl import Workbook, load_workbook

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from superloto_draws import five_hit_combos  # noqa: E402

BASE = os.environ.get("REACT_APP_BACKEND_URL", "http://localhost:8002").rstrip("/")
API = f"{BASE}/api/superloto/draws"
NUMS = [3, 17, 25, 38, 44, 59]


@pytest.fixture(scope="module")
def created():
    ids = []
    yield ids
    for i in ids:
        requests.delete(f"{API}/{i}", timeout=30)


def add(created, date, nums):
    r = requests.post(API, json={"draw_date": date, "main_numbers": nums}, timeout=30)
    assert r.status_code == 200, r.text
    created.append(r.json()["id"])
    return r.json()


def test_five_hit_combos():
    near = five_hit_combos(NUMS)
    assert len(near) == 324 and len({tuple(c) for c in near}) == 324
    assert all(len(set(c) & set(NUMS)) == 5 and c == sorted(c) for c in near)


def test_add_validation_and_duplicate(created):
    d = add(created, "2099-04-01", [59, 3, 44, 17, 38, 25])
    assert d["main_numbers"] == NUMS and "bonus_number" not in d
    for nums in ([1, 2, 3, 4, 5], [1, 2, 3, 4, 5, 61], [1, 2, 3, 4, 5, 5], [0, 2, 3, 4, 5, 6]):
        assert requests.post(API, json={"draw_date": "2099-04-02", "main_numbers": nums}, timeout=30).status_code == 422
    dup = requests.post(API, json={"draw_date": "2099-04-01", "main_numbers": NUMS}, timeout=30)
    assert dup.status_code == 400 and "zaten" in dup.json()["detail"]
    # Süper Loto çekilişi Şans Topu listesine karışmaz
    assert all(x["id"] != d["id"] for x in requests.get(f"{BASE}/api/draws", timeout=60).json())


def test_bulk_text(created):
    text = "02.04.2099 1,2,3,4,5,6\n2099-04-03 7 8 9 10 11 12\nbozuk satır 1 2 3\n03.04.2099 1 2 3 4 5 70"
    r = requests.post(f"{API}/bulk", json={"text": text}, timeout=60).json()
    assert r["added"] == 2 and [e["line"] for e in r["errors"]] == [3, 4]
    created.extend(x["id"] for x in requests.get(API, timeout=60).json()
                   if x["draw_date"] in ("2099-04-02", "2099-04-03"))


def test_excel_template_and_import(created):
    t = requests.get(f"{API}/import-template", timeout=30)
    assert t.status_code == 200 and t.content[:2] == b"PK"
    head = next(load_workbook(io.BytesIO(t.content)).active.iter_rows(values_only=True))
    assert head == ("Tarih", "Sayı 1", "Sayı 2", "Sayı 3", "Sayı 4", "Sayı 5", "Sayı 6")

    wb = Workbook()
    ws = wb.active
    ws.title = "Çekilişler"
    ws.append(["Tarih", "Sayı 1", "Sayı 2", "Sayı 3", "Sayı 4", "Sayı 5", "Sayı 6"])
    ws.append(["05.04.2099", 10, 20, 30, 40, 50, 60])
    ws.append(["06.04.2099", 1, 2, 3, 4, 5])  # eksik sayı
    buf = io.BytesIO()
    wb.save(buf)
    r = requests.post(f"{API}/import-excel", files={"file": ("s.xlsx", buf.getvalue())}, timeout=60).json()
    assert r["added"] == 1 and r["total"] == 2 and r["errors"][0]["line"] == 3
    created.extend(x["id"] for x in requests.get(API, timeout=60).json() if x["draw_date"] == "2099-04-05")


def test_brief_lists_every_draw_newest_first(created):
    """Kuponun kendi çekilişi bu listeden seçilir."""
    rows = requests.get(f"{API}/brief", timeout=30).json()
    assert {tuple(sorted(x)) for x in rows} == {("draw_date", "id", "main_numbers")}
    dates = [x["draw_date"] or "" for x in rows]
    assert dates == sorted(dates, reverse=True) and rows[0] == {k: v for k, v in requests.get(f"{API}/latest", timeout=30).json().items() if k in rows[0]}


def test_latest_and_stats(created):
    latest = requests.get(f"{API}/latest", timeout=30).json()
    assert latest["draw_date"] >= "2099-04-05"
    st = requests.get(f"{API}/stats/summary", timeout=60).json()
    assert st["total_draws"] >= 4 and len(st["main"]) == 60
    assert st["main"][0]["number"] == 1 and st["main"][-1]["number"] == 60
    assert {"most_frequent", "least_frequent", "most_overdue", "top_pairs", "avg_sum", "avg_odd",
            "consecutive_draws", "pool_exact_hits"} <= set(st)
    assert st["consecutive_draws"] >= 2  # 1-6 ve 7-12 ardışık


def test_list_and_match_with_pool(created):
    stats = requests.get(f"{BASE}/api/superloto/stats", timeout=30).json()
    rows = {x["id"]: x for x in requests.get(API, timeout=120).json()}
    d = rows[created[0]]
    if stats["total_combinations"] != 50063860 or stats["loading"] or stats.get("busy"):
        assert d["match"]["exact_id"] is None
        pytest.skip("Süper Loto havuzu dolu değil; havuz eşleşmesi atlandı")
    exact = requests.post(f"{BASE}/api/superloto/filter", json={"numbers": NUMS}, timeout=30).json()["results"][0]["index"]
    assert d["match"]["exact_id"] == exact
    assert [t["count"] for t in d["match"]["tiers"]] == [324, 21465, 496080]

    m = requests.get(f"{API}/{created[0]}/matches", timeout=120).json()
    assert m["exact_id"] == exact and len(m["five_matches"]) == 324
    assert [r["id"] for r in m["five_matches"]] == sorted(r["id"] for r in m["five_matches"])
    sample = m["five_matches"][0]
    assert requests.get(f"{BASE}/api/superloto/combination/{sample['id']}", timeout=30).json()["numbers"] == sample["main_numbers"]
    assert len(set(sample["main_numbers"]) & set(NUMS)) == 5


def test_export_excel(created):
    r = requests.get(f"{API}/export-excel", timeout=120)
    assert r.status_code == 200 and r.content[:2] == b"PK"
    wb = load_workbook(io.BytesIO(r.content), read_only=True)
    assert wb.sheetnames == ["Çekilişler", "Sayı Frekansları"]
    assert next(wb["Çekilişler"].iter_rows(values_only=True))[:8] == (
        "Tarih", "Sayı 1", "Sayı 2", "Sayı 3", "Sayı 4", "Sayı 5", "Sayı 6", "Format")


def test_delete(created):
    i = created.pop()
    assert requests.delete(f"{API}/{i}", timeout=30).status_code == 200
    assert requests.delete(f"{API}/{i}", timeout=30).status_code == 404
    assert requests.get(f"{API}/yok-boyle/matches", timeout=30).status_code == 404
