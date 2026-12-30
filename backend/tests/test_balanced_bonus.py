"""Dengeli artı top: kesin ihtimal hesabı, kayıt/dışa aktarma ve havuzun değişmediği (dağıtım testleri: frontend/src/lib/bonus.test.js)."""
import hashlib
import io
import os
import sys
from itertools import combinations

import pytest
import requests
from PIL import Image

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from coupon_render import read_embedded  # noqa: E402
from prize_odds import TOTAL_FIVES, three_plus_count  # noqa: E402
from test_coupons import COUPONS, new_user, mongo  # noqa: E402,F401

# frontend/src/lib/bonus.test.js ile aynı 20 beşli ve aynı sonuç
FIVES = [[(i * 7 + j * (i % 5 + 2) + j * j) % 34 + 1 for j in range(5)] for i in range(20)]
FIVES_COUNT = 74437


def mask(ns):
    return sum(1 << n for n in ns)


def test_single_column():
    assert three_plus_count([[1, 2, 3, 4, 5]]) == 10 * 406 + 5 * 29 + 1 == 4206
    assert 1 / 14 + 13 / 14 * 4206 / TOTAL_FIVES == pytest.approx(0.0855, abs=5e-5)


def test_formula_matches_every_possible_draw():
    """20 beşli, 9 farklı artı top: formül, 278.256 x 14 çekilişin tek tek sayılmasıyla aynı."""
    assert all(len(set(f)) == 5 for f in FIVES) and len({tuple(sorted(f)) for f in FIVES}) == 20
    count = three_plus_count(FIVES)
    assert count == FIVES_COUNT
    cols = [(mask(f), i % 9 + 1) for i, f in enumerate(FIVES)]
    bonuses = {b for _, b in cols}
    three = sum(any((d & m).bit_count() >= 3 for m, _ in cols) for d in map(mask, combinations(range(1, 35), 5)))
    winning = sum(TOTAL_FIVES if b in bonuses else three for b in range(1, 15))  # artı topu bilen kolon hep kazanır
    assert winning / (TOTAL_FIVES * 14) == pytest.approx(9 / 14 + 5 / 14 * count / TOTAL_FIVES, abs=1e-12)


def test_endpoint_without_login():
    r = requests.post(f"{COUPONS}/three-plus", json={"fives": [[5, 4, 3, 2, 1]]}, timeout=20)
    assert r.json() == {"count": 4206, "total": TOTAL_FIVES, "p3": 4206 / TOTAL_FIVES}
    for bad in ([], [[1, 2, 3, 4]], [[1, 2, 3, 4, 4]], [[1, 2, 3, 4, 35]], [[1, 2, 3, 4, 5]] * 21):
        assert requests.post(f"{COUPONS}/three-plus", json={"fives": bad}, timeout=20).status_code == 422


def pool_hash(db):
    h = hashlib.sha256()
    for c in db.kombinasyon_chunks.find({}).sort("_id", 1):
        h.update(str(c["keys"]).encode())
    return h.hexdigest(), db.kombinasyon_meta.find_one({"_id": "meta"})


def test_saved_and_exported_bonus_is_the_coupons_and_pool_is_untouched(mongo):  # noqa: F811
    pool_url = COUPONS.replace("coupons", "kombinasyonlar/combination")
    if requests.get(f"{pool_url}/20", timeout=10).status_code == 404:
        pytest.skip("Havuz boş")
    before = pool_hash(mongo)
    pool = [requests.get(f"{pool_url}/{i}", timeout=10).json() for i in range(1, 21)]
    cols = []
    for i, p in enumerate(pool):
        b = i % 14 + 1
        tag = {} if b == p["bonus_number"] else {"source_bonus": p["bonus_number"], "bonus_by": "elle" if i % 2 else "dengeli"}
        cols.append({"main_numbers": p["main_numbers"], "bonus_number": b, **tag})
    plain = [{k: c[k] for k in ("main_numbers", "bonus_number")} for c in cols]
    u = new_user(mongo)
    saved = requests.post(COUPONS, headers=u["h"], json={"name": "Dengeli", "columns": cols}).json()
    assert saved["columns"] == cols  # etiketler taslakta korunur
    assert requests.get(COUPONS, headers=u["h"]).json()[0]["columns"] == cols
    png = requests.get(f"{COUPONS}/{saved['id']}/export", headers=u["h"], params={"format": "png"}).content
    assert read_embedded(Image.open(io.BytesIO(png)).info["kolon-havuzu"])["columns"] == plain
    token = requests.post(f"{COUPONS}/{saved['id']}/share", headers=u["h"]).json()["share_token"]
    assert requests.get(f"{COUPONS}/shared/{token}").json()["columns"] == plain
    assert pool_hash(mongo) == before
    assert [requests.get(f"{pool_url}/{i}", timeout=10).json() for i in range(1, 21)] == pool


def test_old_drafts_and_tag_rules(mongo):  # noqa: F811
    u = new_user(mongo)
    old = {"main_numbers": [1, 2, 3, 4, 5], "bonus_number": 7}
    assert requests.post(COUPONS, headers=u["h"], json={"columns": [old]}).json()["columns"] == [old]
    for bad in ({**old, "source_bonus": 3}, {**old, "bonus_by": "elle"}, {**old, "source_bonus": 15, "bonus_by": "elle"}):
        assert requests.post(COUPONS, headers=u["h"], json={"columns": [bad]}).status_code == 422
    sl = {"main_numbers": [1, 2, 3, 4, 5, 6], "source_bonus": 3, "bonus_by": "elle"}
    assert requests.post(COUPONS, headers=u["h"], json={"game": "superloto", "columns": [sl]}).status_code == 422


def test_bonus_only_is_a_prize_in_results():
    from coupon_render import evaluate
    draw = {"main_numbers": [1, 2, 3, 4, 5], "bonus_number": 7}
    def result(main, bonus):
        r = evaluate({"main_numbers": main, "bonus_number": bonus}, draw)
        return r["key"], r["winning"]
    assert result([10, 11, 12, 13, 14], 7) == ("0+1", True)
    assert result([10, 11, 12, 13, 14], 8) == ("0+0", False)
    assert result([1, 2, 12, 13, 14], 8) == ("2+0", False)
    assert result([1, 11, 12, 13, 14], 7) == ("1+1", True)
