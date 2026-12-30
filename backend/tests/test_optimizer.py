"""Kupon optimize edici. Algoritma testleri modülü doğrudan çağırır; son bölüm çalışan backend'e gider."""
import os
import sys
import time
from itertools import combinations

import numpy as np
import pytest
import requests

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import coupon_optimizer as co  # noqa: E402
from prize_odds import TOTAL_FIVES, three_plus_count  # noqa: E402
from test_balanced_bonus import pool_hash  # noqa: E402
from test_coupons import BASE, COUPONS, mongo  # noqa: E402,F401

FIVES = np.array(list(combinations(range(1, 35), 5)))
POOL = f"{BASE}/api/kombinasyonlar"


def draw(rng, n):
    return FIVES[rng.choice(len(FIVES), n, replace=False)].tolist()


def test_better_than_random():
    rng = np.random.default_rng(2026)
    random_p3 = [three_plus_count(draw(rng, 20)) / TOTAL_FIVES for _ in range(200)]
    best, slowest = [], 0
    for _ in range(20):
        cands = draw(rng, 500)
        t = time.time()
        res = co.optimize(cands, 20)
        slowest = max(slowest, time.time() - t)
        picks = [cands[i] for i in res["chosen"]]
        assert len({tuple(p) for p in picks}) == 20
        assert res["p3"] == three_plus_count(picks) / TOTAL_FIVES
        best.append(res["p3"])
    print(f"\nOLCUM rastgele 200: %{100 * np.mean(random_p3):.2f} | optimize 20: %{100 * np.mean(best):.2f} "
          f"(en az %{100 * min(best):.2f}, en cok %{100 * max(best):.2f}) | en uzun {slowest:.2f} sn")
    assert np.mean(best) > np.mean(random_p3) + 0.01
    assert abs(np.mean(random_p3) - 0.263) < 0.003  # karnede yazan karşılaştırma
    assert slowest < 10


def test_penalty_definition():
    a, b = [1, 2, 3, 4, 5], [1, 2, 3, 33, 34]  # 3 ortak → 4*(3-1)^2 = 16
    usage = [2, 2, 2, 1, 1] + [0] * 27 + [1, 1]
    spread = sum((u - 10 / 34) ** 2 for u in usage)
    assert co.penalty([a, b], False) == pytest.approx(16 + spread)
    assert co.penalty([a, b], True) == pytest.approx(17 + spread)  # yalnız a'nın tümü 31 ve altı
    assert co.penalty([a, [1, 6, 7, 8, 9]], False) == pytest.approx(1 * (2 - 10 / 34) ** 2 + 8 * (1 - 10 / 34) ** 2 + 25 * (10 / 34) ** 2)


def test_incremental_search_matches_brute_force():
    rng = np.random.default_rng(3)
    cands, fixed = draw(rng, 9), draw(rng, 3)
    best = min(co.penalty(fixed + list(c), True) for c in combinations(cands, 3))
    old = co.FINALISTS
    try:
        co.FINALISTS = 1  # yalnız en düşük ceza
        res = co.optimize(cands, 3, fixed, True, seed=1)
    finally:
        co.FINALISTS = old
    assert res["penalty"] == pytest.approx(best)


def test_all_candidates_needed_and_too_few():
    cands = draw(np.random.default_rng(4), 6)
    assert sorted(co.optimize(cands, 6)["chosen"]) == list(range(6))
    with pytest.raises(ValueError):
        co.optimize(cands, 7)
    assert co.unique_candidates([[1, 2, 3, 4, 5], [5, 4, 3, 2, 1], [1, 2, 3, 4, 6], [1, 2, 3, 4, 7]], [[1, 2, 3, 4, 7]]) == [0, 2]


# ---------- Çalışan backend ----------
def ask(**k):
    return requests.post(f"{COUPONS}/optimize", json=k, timeout=30)


def combo(i):
    return requests.get(f"{POOL}/combination/{i}", timeout=10).json()


@pytest.fixture
def pool():
    if requests.get(f"{POOL}/stats", timeout=20).json()["total_combinations"] < 1000:
        pytest.skip("Havuz boş")


def test_random_source_time_and_pool_untouched(pool, mongo):  # noqa: F811
    before = pool_hash(mongo)
    t = time.time()
    r = ask()
    took = time.time() - t
    body = r.json()
    print(f"\nOLCUM uc nokta: {took:.2f} sn, p3 %{100 * body['p3']:.2f}")
    assert r.status_code == 200 and took < 10
    assert body["candidates"] == 500 and len({tuple(c["main_numbers"]) for c in body["columns"]}) == 20
    assert all(set(c) == {"main_numbers", "bonus_number"} for c in body["columns"])  # havuz ID'si dönmez
    assert ask(candidates=1000, count=1).status_code == 200
    assert pool_hash(mongo) == before


def test_every_pick_is_from_the_id_list(pool):
    ids = list(range(501, 541))
    listed = {(tuple(c["main_numbers"]), c["bonus_number"]) for c in map(combo, ids)}
    body = ask(ids=ids + ids + [0, 999999999], candidates=100).json()  # yinelenen ve havuzda olmayan ID'ler atlanır
    assert body["candidates"] == 40
    assert {(tuple(c["main_numbers"]), c["bonus_number"]) for c in body["columns"]} <= listed and len(body["columns"]) == 20


def test_fill_mode_counts_existing_columns(pool):
    fixed = [combo(i)["main_numbers"] for i in range(501, 509)]
    body = ask(fixed=fixed, ids=list(range(501, 541)), candidates=100).json()
    picks = [c["main_numbers"] for c in body["columns"]]
    assert len(picks) == 12 and body["candidates"] == 32 and not any(p in fixed for p in picks)
    assert body["p3"] == three_plus_count(fixed + picks) / TOTAL_FIVES
    assert ask(fixed=fixed, count=8).status_code == 400


def test_messages(pool):
    r = ask(ids=[1, 2, 3])
    assert r.status_code == 400 and "3 uygun aday var, 20 kolon" in r.json()["detail"]
    assert "0 uygun aday" in ask(ids=[]).json()["detail"]
    for bad in ({"count": 0}, {"count": 21}, {"candidates": 250}, {"fixed": [[1, 2, 3]]}, {"x": 1}):
        assert ask(**bad).status_code == 422


@pytest.mark.skipif(not os.environ.get("DB_NAME", "").endswith("_test"), reason="havuzu boşaltır: yalnız test veritabanında")
def test_empty_pool_message(mongo):  # noqa: F811
    """Havuzu boşaltıp yeniden üretir; gerçek veritabanında hiç çalışmaz."""
    stats = requests.get(f"{POOL}/stats", timeout=20).json()
    assert requests.post(f"{POOL}/clear", timeout=30).status_code == 200
    try:
        r = ask()
        assert r.status_code == 409 and r.json()["detail"] == "Önce havuzu üretin."
        assert ask(ids=[1, 2]).status_code == 409
    finally:
        if stats["total_combinations"]:
            requests.post(f"{POOL}/generate", json={"seed": 5}, timeout=60)
