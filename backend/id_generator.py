import math
import random
from typing import List, Optional

import numpy as np


class InfeasibleError(ValueError):
    pass


KINDS = {
    "arithmetic": (lambda x: x, lambda u: u, lambda x: float(x), True),
    "geometric": (np.log, np.exp, math.log, True),
    "harmonic": (lambda x: 1.0 / x, lambda u: 1.0 / u, lambda x: 1.0 / x, False),
}
LABELS = {"arithmetic": "aritmetik", "geometric": "geometrik", "harmonic": "harmonik"}


def tr(x: float) -> str:
    return f"{x:,.4f}".replace(",", "X").replace(".", ",").replace("X", ".")


def mean_of(kind: str, vals) -> Optional[float]:
    vals = [int(v) for v in vals]
    n = len(vals)
    if kind == "arithmetic":
        return math.fsum(vals) / n
    if min(vals) <= 0:
        return None
    if kind == "geometric":
        return math.exp(math.fsum(math.log(v) for v in vals) / n)
    return n / math.fsum(1.0 / v for v in vals)


def summarize(vals: List[int]) -> dict:
    arr = np.array(vals, dtype=np.float64)
    return {
        "arithmetic": mean_of("arithmetic", vals),
        "geometric": mean_of("geometric", vals),
        "harmonic": mean_of("harmonic", vals),
        "min": int(arr.min()),
        "max": int(arr.max()),
        "std": float(arr.std()),
        "count": len(vals),
        "unique": len(set(vals)) == len(vals),
    }


def achievable_range(kind: str, lo: int, hi: int, n: int):
    return mean_of(kind, range(lo, lo + n)), mean_of(kind, range(hi - n + 1, hi + 1))


def _dedupe(vals: np.ndarray, lo: int, hi: int, order: np.ndarray) -> np.ndarray:
    s = vals[order].astype(np.int64)
    idx = np.arange(s.size, dtype=np.int64)
    s = np.maximum.accumulate(s - idx) + idx
    top = hi - (s.size - 1 - idx)
    s = np.minimum(s, top)
    out = np.empty_like(s)
    out[order] = s
    return out


def _fsum(f, x: np.ndarray) -> float:
    return math.fsum(f(x.astype(np.float64)).tolist())


def _swap_round(x: np.ndarray, f, lo, hi, R):
    # replace members with free slots (smallest useful jumps first) when ±1 moves lack capacity
    mask = np.ones(hi - lo + 1, dtype=bool)
    mask[x - lo] = False
    free = np.nonzero(mask)[0] + lo
    if not free.size:
        return
    fx, ff = f(x.astype(np.float64)), f(free.astype(np.float64))
    sign = 1.0 if R > 0 else -1.0
    xs = np.argsort(sign * fx)
    fs_ = np.argsort(-sign * ff)
    m = min(xs.size, fs_.size)
    delta = sign * (ff[fs_[:m]] - fx[xs[:m]])
    k = int(np.searchsorted(-delta, 0, side="left"))
    if not k:
        return
    xs, fs_, delta = xs[:k][::-1], fs_[:k][::-1], delta[:k][::-1]
    j = int(np.searchsorted(np.cumsum(delta), abs(R), side="right"))
    if not j and delta[0] >= 2 * abs(R):
        return
    j = max(j, 1)
    x[xs[:j]] = free[fs_[:j]]


def _fine_tune(x: np.ndarray, kind, lo, hi, total, nprng, shuffle):
    f, _, _, inc = KINDS[kind]
    n = x.size
    tol = 0.5 if kind == "arithmetic" else 1e-10 * (n if kind == "geometric" else abs(total))
    best, stall = math.inf, 0
    for _ in range(150):
        R = total - _fsum(f, x)
        if abs(R) <= tol:
            break
        stall = stall + 1 if abs(R) > 0.99 * best else 0
        best = min(best, abs(R))
        if stall >= 4:
            break
        step = 1 if (R > 0) == inc else -1
        y = x + step
        srt = np.sort(x)
        pos = np.clip(np.searchsorted(srt, y), 0, n - 1)
        cand = np.nonzero((y >= lo) & (y <= hi) & (srt[pos] != y))[0]
        if not cand.size:
            break
        if shuffle:
            cand = nprng.permutation(cand)
        d = np.abs(f(y[cand].astype(np.float64)) - f(x[cand].astype(np.float64)))
        r = abs(R)
        if d.sum() < r and hi - lo < 5_000_000:
            _swap_round(x, f, lo, hi, R)
            continue
        k = int(np.searchsorted(np.cumsum(d), r, side="right"))
        moved = list(cand[:k])
        r -= float(d[:k].sum())
        rest = np.argsort(-d[k:]) + k
        for j in rest.tolist():
            if d[j] <= r:
                moved.append(cand[j])
                r -= d[j]
        if moved:
            x[np.array(moved)] += step
            continue
        j = int(np.argmin(np.abs(r - d)))
        if d[j] >= 2 * r:
            break
        x[cand[j]] += step
    return x


def generate(lo: int, hi: int, n: int, kind: str, target: Optional[float], dist: str, seed: Optional[int] = None) -> List[int]:
    rng = random.Random(seed)
    homo = dist == "homogeneous"

    if kind == "none":
        if homo:
            return np.rint(np.linspace(lo, hi, n)).astype(np.int64).tolist() if n > 1 else [lo]
        return rng.sample(range(lo, hi + 1), n)

    low, high = achievable_range(kind, lo, hi, n)
    eps = 1e-12 * max(1.0, abs(target))
    if target < low - eps or target > high + eps:
        raise InfeasibleError(
            f"Girilen hedef ortalama seçilen Min-Max aralığı için matematiksel olarak imkansız. "
            f"{n} adet benzersiz sayı ile ulaşılabilir {LABELS[kind]} ortalama aralığı: {tr(low)} – {tr(high)}"
        )
    if abs(target - low) <= eps:
        return list(range(lo, lo + n))
    if abs(target - high) <= eps:
        return list(range(hi - n + 1, hi + 1))

    f, _, fs, _ = KINDS[kind]
    fT = float(f(float(target)))

    span = hi - lo + 1
    if 2 * n > span:
        # dense case: build the sparse complement, then invert it
        m = span - n
        comp_f = (_fsum(f, np.arange(lo, hi + 1)) - n * fT) / m
        comp = generate(lo, hi, m, kind, float(KINDS[kind][1](comp_f)), dist, rng.randrange(2**32))
        mask = np.ones(span, dtype=bool)
        mask[np.array(comp, dtype=np.int64) - lo] = False
        vals = (np.nonzero(mask)[0] + lo).tolist()
        if not homo:
            rng.shuffle(vals)
        return vals

    if homo:
        finv = KINDS[kind][1]
        fa, fb = float(f(float(lo))), float(f(float(hi)))
        a, b = min(fa, fb), max(fa, fb)
        h = min(fT - a, b - fT)
        u = np.linspace(fT - h, fT + h, n) if n > 1 else np.array([fT])
    else:
        # sample in linear (arithmetic) or log space, then shift to hit the target
        log_space = kind != "arithmetic"
        finv = np.exp if log_space else (lambda v: v)
        s = math.log if log_space else float
        a, b, sT = s(lo), s(hi), s(target)
        nprng = np.random.default_rng(rng.randrange(2**32))
        m = min(max((sT - a) / (b - a), 0.02), 0.98)
        kappa = rng.uniform(2.0, 6.0)
        u = a + (b - a) * nprng.beta(m * kappa, (1 - m) * kappa, n)

    order = np.argsort(-u if homo and kind == "harmonic" else u, kind="stable")

    def to_ints(c):
        with np.errstate(divide="ignore", over="ignore"):
            x = finv(np.clip(u + c, a, b))
        return _dedupe(np.clip(np.rint(np.nan_to_num(x, nan=lo, posinf=hi)), lo, hi).astype(np.int64), lo, hi, order)

    total = n * fT
    inc = homo or KINDS[kind][3]
    c_lo, c_hi = a - b, b - a
    for _ in range(60):
        c = (c_lo + c_hi) / 2
        below = float(np.sum(f(to_ints(c).astype(np.float64)))) < total
        if below == inc:
            c_lo = c
        else:
            c_hi = c
    x = to_ints((c_lo + c_hi) / 2)
    if not homo:
        x = x[np.array(rng.sample(range(n), n))]
    vals = _fine_tune(x, kind, lo, hi, total, np.random.default_rng(rng.randrange(2**32)), not homo).tolist()
    return sorted(vals) if homo else vals
