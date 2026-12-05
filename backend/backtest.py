"""Geriye dönük test (backtest).

Bir seçim yöntemini geçmiş çekilişlerde, sanki o haftalar gerçekten oynanmış gibi
oynatır ve sonucu tamamen rastgele seçimle ve teorik beklentiyle karşılaştırır.

Kullanıcının yöntemi ("yontem_*"), her test haftası için:
  1. Yeni bir havuz oluşturur (278.256 beşlinin rastgele permütasyonu + her beşliye
     rastgele artı top) — server.generate_keys ile aynı mantık.
  2. O haftadan ÖNCEKİ çekilişlerin havuzdaki ID'lerini bulur; havuzdaki artı topu
     gerçek artı topla tutanları alır ("artı top tutan ID'ler").
  3. Bu ID'lerin aritmetik / geometrik / harmonik ortalamasını alır.
  4. id_generator.generate ile bu ortalamayı veren `count` adet yeni ID üretir.
  5. Her ID için havuzu yeniden oluşturup o ID'deki kombinasyonu alır.

5. adımdaki "her ID'den önce havuzu yenile" işlemi: tamamen rastgele karıştırılmış
bir havuzun herhangi bir sabit pozisyonundaki eleman, 278.256 beşliden herhangi
biri olmaya EŞİT olasılıklıdır; artı top da 1–14 arasında eşit olasılıklıdır. Bu
yüzden varsayılan modda (hizli) o pozisyonun içeriği doğrudan bu dağılımdan çekilir.
`tam_simulasyon=True` verilirse her ID için gerçekten yeni bir permütasyon
oluşturulur (çok daha yavaş, sonuç istatistiksel olarak aynıdır) — kendin doğrulamak
istersen bunu kullan.
"""
import math
from itertools import combinations
from typing import Dict, List, Optional, Sequence, Tuple

import numpy as np

import id_generator as gen

N_FIVES = math.comb(34, 5)  # 278.256
N_BONUS = 14
M34 = (1 << 34) - 1

TIERS = ["5+1", "5", "4+1", "4", "3+1", "3", "2+1", "1+1"]
STRATEGIES = {
    "rastgele": "Tamamen rastgele",
    "yontem_aritmetik": "Senin yöntemin (aritmetik)",
    "yontem_geometrik": "Senin yöntemin (geometrik)",
    "yontem_harmonik": "Senin yöntemin (harmonik)",
}
KIND_OF = {"yontem_aritmetik": "arithmetic", "yontem_geometrik": "geometric", "yontem_harmonik": "harmonic"}


def _mask(nums: Sequence[int]) -> int:
    m = 0
    for n in nums:
        m |= 1 << (n - 1)
    return m


# Tüm beşlilerin maskeleri, sayısal sıralı (maske -> indeks araması için)
ALL_MASKS = np.sort(np.array([_mask(c) for c in combinations(range(1, 35), 5)], dtype=np.int64))


def tier_of(hits: np.ndarray, bonus_ok: np.ndarray) -> np.ndarray:
    """Her kombinasyon için ödül kademesi indeksi (TIERS), ödülsüzse -1."""
    t = np.full(hits.shape, -1, dtype=np.int64)
    t[(hits == 5) & bonus_ok] = 0
    t[(hits == 5) & ~bonus_ok] = 1
    t[(hits == 4) & bonus_ok] = 2
    t[(hits == 4) & ~bonus_ok] = 3
    t[(hits == 3) & bonus_ok] = 4
    t[(hits == 3) & ~bonus_ok] = 5
    t[(hits == 2) & bonus_ok] = 6
    t[(hits == 1) & bonus_ok] = 7
    return t


def theory_probs() -> Dict[str, float]:
    """Tek bir kombinasyonun her kademeyi tutturma olasılığı (tam hesap)."""
    pk = {k: math.comb(5, k) * math.comb(29, 5 - k) / N_FIVES for k in range(6)}
    b, nb = 1 / N_BONUS, 1 - 1 / N_BONUS
    return {"5+1": pk[5] * b, "5": pk[5] * nb, "4+1": pk[4] * b, "4": pk[4] * nb,
            "3+1": pk[3] * b, "3": pk[3] * nb, "2+1": pk[2] * b, "1+1": pk[1] * b}


def _new_pool(rng: np.random.Generator) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Havuz: pozisyon p'de ALL_MASKS[perm[p]] beşlisi ve bonus[p] artı topu var."""
    perm = rng.permutation(N_FIVES)
    bonus = rng.integers(1, N_BONUS + 1, size=N_FIVES)
    inv = np.empty(N_FIVES, dtype=np.int64)
    inv[perm] = np.arange(N_FIVES)
    return perm, bonus, inv


def _bonus_hit_ids(prior: List[Tuple[int, int]], pool) -> Tuple[List[int], List[int]]:
    perm, bonus, inv = pool
    masks = np.array([m for m, _ in prior], dtype=np.int64)
    pos = inv[np.searchsorted(ALL_MASKS, masks)]
    ok = bonus[pos] == np.array([b for _, b in prior])
    ids = (pos + 1).tolist()
    return [i for i, o in zip(ids, ok) if o], ids


def _pick_strategy(strategy: str, prior, count: int, rng, full_sim: bool, info: dict):
    if strategy == "rastgele":
        five = rng.choice(N_FIVES, size=count, replace=False)
        return ALL_MASKS[five], rng.integers(1, N_BONUS + 1, size=count)

    pool = _new_pool(rng)
    hit_ids, all_ids = _bonus_hit_ids(prior, pool)
    info["artı_tutan_id_sayisi"].append(len(hit_ids))
    src = hit_ids
    if len(hit_ids) < 2:  # ortalama alınamayacak kadar az; tüm önceki ID'lere düş
        info["yedek_kullanildi"] += 1
        src = all_ids
    kind = KIND_OF[strategy]
    target = gen.mean_of(kind, src)
    target = min(max(target, gen.achievable_range(kind, 1, N_FIVES, count)[0]),
                 gen.achievable_range(kind, 1, N_FIVES, count)[1])
    ids = np.array(gen.generate(1, N_FIVES, count, kind, target, "stochastic", int(rng.integers(2**32))), dtype=np.int64)

    if full_sim:  # her ID'den önce havuzu gerçekten yenile
        five = np.empty(count, dtype=np.int64)
        bon = np.empty(count, dtype=np.int64)
        for j, i in enumerate(ids):
            perm = rng.permutation(N_FIVES)
            five[j] = perm[i - 1]
            bon[j] = rng.integers(1, N_BONUS + 1)
        return ALL_MASKS[five], bon
    # eşdeğer hızlı yol (açıklama dosyanın başında)
    return ALL_MASKS[rng.integers(N_FIVES, size=count)], rng.integers(1, N_BONUS + 1, size=count)


def run(draws: List[Tuple[str, List[int], int]], count: int = 100, repeats: int = 20,
        min_history: int = 10, cost_per_combo: float = 15.0,
        prizes: Optional[Dict[str, float]] = None, strategies: Optional[List[str]] = None,
        seed: Optional[int] = None, full_sim: bool = False) -> dict:
    """draws: (tarih, 5 ana sayı, artı top) listesi. Tarihe göre eskiden yeniye sıralanır."""
    draws = sorted(draws, key=lambda d: d[0] or "")
    enc = [(_mask(m), b) for _, m, b in draws]
    weeks = list(range(min_history, len(draws)))
    if not weeks:
        raise ValueError(f"En az {min_history + 1} çekiliş gerekli (şu an {len(draws)}).")
    strategies = strategies or list(STRATEGIES)
    prizes = prizes or {}
    rng = np.random.default_rng(seed)

    res = {s: {"tiers": np.zeros(len(TIERS), dtype=np.int64), "weekly_wins": [],
               "info": {"artı_tutan_id_sayisi": [], "yedek_kullanildi": 0}} for s in strategies}

    for _ in range(repeats):
        for w in weeks:
            dmask, dbonus = enc[w]
            prior = enc[:w]
            for s in strategies:
                masks, bon = _pick_strategy(s, prior, count, rng, full_sim, res[s]["info"])
                t = tier_of(np.bitwise_count(masks & dmask), bon == dbonus)
                won = t[t >= 0]
                np.add.at(res[s]["tiers"], won, 1)
                res[s]["weekly_wins"].append(int(won.size))

    plays = repeats * len(weeks) * count
    probs = theory_probs()
    p_any = sum(probs.values())
    exp_any, sd_any = plays * p_any, math.sqrt(plays * p_any * (1 - p_any))

    out = []
    for s in strategies:
        r = res[s]
        tiers = {name: int(r["tiers"][i]) for i, name in enumerate(TIERS)}
        total_wins = int(sum(tiers.values()))
        prize_total = sum(tiers[k] * float(prizes.get(k, 0) or 0) for k in TIERS)
        hits = r["info"]["artı_tutan_id_sayisi"]
        out.append({
            "strategy": s, "label": STRATEGIES[s], "tiers": tiers,
            "total_wins": total_wins,
            "wins_per_week": total_wins / (repeats * len(weeks)),
            "z_vs_theory": (total_wins - exp_any) / sd_any if sd_any else 0.0,
            "prize_total": prize_total, "cost_total": plays * cost_per_combo,
            "net": prize_total - plays * cost_per_combo,
            "avg_bonus_hit_ids": (sum(hits) / len(hits)) if hits else None,
            "fallback_weeks": r["info"]["yedek_kullanildi"],
        })

    return {
        "params": {"count": count, "repeats": repeats, "min_history": min_history,
                   "cost_per_combo": cost_per_combo, "full_sim": full_sim, "seed": seed},
        "weeks_tested": len(weeks), "first_week": draws[weeks[0]][0], "last_week": draws[weeks[-1]][0],
        "plays_per_strategy": plays,
        "theory": {"tiers": {k: plays * v for k, v in probs.items()},
                   "total_wins": exp_any, "total_wins_sd": sd_any,
                   "prize_total": sum(plays * probs[k] * float(prizes.get(k, 0) or 0) for k in TIERS)},
        "results": out,
        "tier_names": TIERS,
    }
