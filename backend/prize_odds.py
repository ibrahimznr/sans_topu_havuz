"""Şans Topu kuponunda en az bir kolonda 3+ ana sayı tutma ihtimali (p3): 278.256 beşlinin tamamı taranır, simülasyon yoktur."""
from functools import lru_cache
from itertools import combinations
from typing import Iterable, List

import numpy as np

TOTAL_FIVES = 278256


@lru_cache(maxsize=1)
def _all_fives() -> np.ndarray:
    return np.array([sum(1 << (n - 1) for n in c) for c in combinations(range(1, 35), 5)], dtype=np.int64)


@lru_cache(maxsize=4096)
def _count(masks: tuple) -> int:
    fives = _all_fives()
    hit = np.zeros(fives.size, dtype=bool)
    for m in masks:
        hit |= np.bitwise_count(fives & m) >= 3
    return int(hit.sum())


def three_plus_count(fives: Iterable[List[int]]) -> int:
    """Kolonlardan en az birinin 3 veya daha fazla sayısını tutturduğu çekiliş (beşli) sayısı."""
    return _count(tuple(sorted({sum(1 << (n - 1) for n in five) for five in fives})))
