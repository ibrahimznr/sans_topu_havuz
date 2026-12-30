"""Şans Topu kupon optimize edici: adaylar arasından ortak sayısı az, 1-34 sayılarını dengeli kullanan kolonları seçer.

Ceza (düşük olan iyi): kolon çiftinde k ortak sayı için k >= 2 ise 4*(k-1)^2; her sayı için (kullanım - 5N/34)^2;
31 filtresi açıksa tüm sayıları 31 ve altı olan seçilmiş kolon başına 1. 5+1 ihtimalini değiştirmez, yalnızca p3'ü yükseltir.
"""
from typing import List, Optional, Sequence

import numpy as np

from prize_odds import TOTAL_FIVES, three_plus_count

STARTS = 25
TRIES = 6000     # her başlangıç için değiştirme denemesi
FINALISTS = 5    # p3'ü kesin hesaplanan en düşük cezalı kupon
NUMBERS = 34


def usage_matrix(fives: Sequence[Sequence[int]]) -> np.ndarray:
    a = np.zeros((len(fives), NUMBERS), dtype=np.int64)
    for i, five in enumerate(fives):
        a[i, np.asarray(five) - 1] = 1
    return a


def pair_cost(shared: np.ndarray) -> np.ndarray:
    return np.where(shared >= 2, 4 * (shared - 1) ** 2, 0)


def penalty(fives: Sequence[Sequence[int]], avoid_low: bool) -> float:
    """Kuponun toplam cezası (tanımın düz hali; arama bunun farklarıyla çalışır)."""
    a = usage_matrix(fives)
    pairs = pair_cost(a @ a.T)[np.triu_indices(len(fives), 1)].sum()
    spread = ((a.sum(axis=0) - 5 * len(fives) / NUMBERS) ** 2).sum()
    low = sum(max(f) <= 31 for f in fives) if avoid_low else 0
    return float(pairs + spread + low)


def optimize(candidates: List[List[int]], need: int, fixed: Sequence[Sequence[int]] = (), avoid_low: bool = True,
             seed: Optional[int] = None) -> dict:
    """candidates: benzersiz ve fixed'de olmayan beşliler. Seçilenlerin indekslerini, cezayı ve kesin p3'ü döner."""
    m = len(candidates)
    if not 1 <= need <= m:
        raise ValueError("Aday sayısı yetersiz.")
    rng = np.random.default_rng(seed)
    a = usage_matrix(candidates)
    cost = pair_cost(a @ a.T)
    np.fill_diagonal(cost, 0)
    own = np.zeros(m)  # kolonun seçimden bağımsız cezası: sabit kolonlarla ortaklık + 31 filtresi
    used = np.zeros(NUMBERS)
    if len(fixed):
        f = usage_matrix(fixed)
        own += pair_cost(a @ f.T).sum(axis=1)
        used += f.sum(axis=0)
    if avoid_low:
        own += np.array([max(c) <= 31 for c in candidates])

    rows = np.arange(STARTS)
    chosen = np.argsort(rng.random((STARTS, m)), axis=1)[:, :need]
    diff = used + a[chosen].sum(axis=1) - 5 * (need + len(fixed)) / NUMBERS  # kullanım - hedef
    if m > need:
        slots, news = rng.integers(need, size=(TRIES, STARTS)), rng.integers(m, size=(TRIES, STARTS))
        for slot, new in zip(slots, news):  # tüm başlangıçlar aynı anda birer deneme yapar
            old = chosen[rows, slot]
            change = a[new] - a[old]
            delta = (cost[new[:, None], chosen].sum(axis=1) - cost[new, old] - cost[old[:, None], chosen].sum(axis=1)
                     + own[new] - own[old] + (change * (2 * diff + change)).sum(axis=1))
            ok = (delta <= 1e-9) & ~(chosen == new[:, None]).any(axis=1)
            chosen[rows[ok], slot[ok]] = new[ok]
            diff[ok] += change[ok]

    fixed = [list(f) for f in fixed]
    coupons = {tuple(sorted(c)) for c in chosen.tolist()}
    ranked = sorted((penalty(fixed + [candidates[i] for i in c], avoid_low), c) for c in coupons)[:FINALISTS]
    score, neg, best = max((three_plus_count(fixed + [candidates[i] for i in c]), -p, c) for p, c in ranked)
    return {"chosen": list(best), "penalty": -neg, "p3": score / TOTAL_FIVES}


def unique_candidates(fives: Sequence[Sequence[int]], fixed: Sequence[Sequence[int]] = ()) -> List[int]:
    """Yinelenen ve kuponda zaten olan beşliler atılır; kalanların sıra numaraları."""
    seen, out = {tuple(sorted(f)) for f in fixed}, []
    for i, five in enumerate(fives):
        k = tuple(sorted(five))
        if k not in seen:
            seen.add(k)
            out.append(i)
    return out
