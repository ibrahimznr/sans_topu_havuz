// Şans Topu kuponunda artı topların dengeli dağıtımı. Yalnızca kupondaki kolonlar değişir; havuza hiç yazılmaz.
// Artı topu değiştirilen kolon, havuzdaki değeri source_bonus'ta ve nasıl değiştiğini bonus_by'da taşır.
export const BONUS_MAX = 14;
export const BY_BALANCE = "dengeli";
export const BY_HAND = "elle";
export const ALL_BONUSES = Array.from({ length: BONUS_MAX }, (_, i) => i + 1);
const MAX_BALANCE = 20; // kupon sınırı; eşleştirme bu boyuta göre kesin çözülür

const shuffle = (list, rng) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const mainKey = (c) => c.main_numbers.join("-");
const sourceOf = (c) => c.source_bonus ?? c.bonus_number;
const exactKey = (c) => `${mainKey(c)}+${c.bonus_number}`;
const sourceKey = (c) => `${mainKey(c)}+${sourceOf(c)}`;

export const bonusCounts = (cols) => {
  const n = Array(BONUS_MAX + 1).fill(0);
  cols.forEach((c) => { n[c.bonus_number] += 1; });
  return n; // n[artı top] = kaç kolonda
};
export const missingBonuses = (cols) => {
  const n = bonusCounts(cols);
  return ALL_BONUSES.filter((b) => !n[b]);
};
export const isBalanced = (cols) => {
  const n = bonusCounts(cols).slice(1);
  return Math.min(...n) >= Math.floor(cols.length / BONUS_MAX) && Math.max(...n) <= Math.ceil(cols.length / BONUS_MAX);
};

export const withBonus = (col, bonus, by) => {
  const source = sourceOf(col);
  const base = { main_numbers: col.main_numbers, bonus_number: bonus };
  return bonus === source ? base : { ...base, source_bonus: source, bonus_by: by };
};

// Aynı beşli kuponda başka satırda varsa onun artı topları verilemez (iki kolon birebir aynı olurdu)
export const takenBonuses = (cols, index) =>
  new Set(cols.filter((c, i) => i !== index && mainKey(c) === mainKey(cols[index])).map((c) => c.bonus_number));

// Kupona eklenecek kolonlar. balanced kapalıysa havuzdaki artı top aynen kalır.
export const planAdd = (current, cols, { balanced, max, rng = Math.random }) => {
  const have = new Set(current.flatMap((c) => [exactKey(c), sourceKey(c)]));
  const fresh = [];
  for (const c of cols) {
    const k = exactKey(c);
    if (!have.has(k)) { have.add(k); fresh.push(c); }
  }
  let accepted = fresh.slice(0, Math.max(0, max - current.length));
  if (balanced) {
    const all = [...current];
    accepted = accepted.map((c) => {
      const counts = bonusCounts(all);
      const taken = takenBonuses([...all, c], all.length);
      const free = ALL_BONUSES.filter((b) => !taken.has(b));
      const least = Math.min(...free.map((b) => counts[b]));
      const pool = free.filter((b) => counts[b] === least);
      const out = withBonus(c, pool[Math.floor(rng() * pool.length)], BY_BALANCE);
      all.push(out);
      return out;
    });
  }
  return { accepted, freshCount: fresh.length };
};

export const overlap = (a, b) => a.main_numbers.filter((n) => b.main_numbers.includes(n)).length;

// n kolondan, ortak ana sayı toplamı en küçük olan `pairs` ayrık çift (kesin çözüm, alt küme üzerinde DP)
const bestPairs = (cols, pairs) => {
  const n = cols.length;
  const NONE = 255;
  const cost = cols.map((a) => cols.map((b) => (mainKey(a) === mainKey(b) ? NONE : overlap(a, b))));
  const memo = new Uint8Array((1 << n) * (pairs + 1)); // 0: hesaplanmadı, değer + 1
  const solve = (mask, left, free) => {
    if (!left) return 0;
    if (free < 2 * left) return NONE;
    const at = mask * (pairs + 1) + left;
    if (memo[at]) return memo[at] === NONE ? NONE : memo[at] - 1;
    let i = 0;
    while (mask & (1 << i)) i++;
    let best = solve(mask | (1 << i), left, free - 1);
    for (let j = i + 1; j < n && best; j++) {
      if (mask & (1 << j) || cost[i][j] === NONE) continue;
      const rest = solve(mask | (1 << i) | (1 << j), left - 1, free - 2);
      if (rest !== NONE) best = Math.min(best, rest + cost[i][j]);
    }
    memo[at] = best === NONE ? NONE : best + 1;
    return best;
  };
  const out = [];
  let mask = 0, left = pairs, free = n;
  while (left) {
    const target = solve(mask, left, free);
    let i = 0;
    while (mask & (1 << i)) i++;
    let mate = -1;
    for (let j = i + 1; j < n && mate < 0; j++) {
      if (mask & (1 << j) || cost[i][j] === NONE) continue;
      const rest = solve(mask | (1 << i) | (1 << j), left - 1, free - 2);
      if (rest !== NONE && rest + cost[i][j] === target) mate = j;
    }
    mask |= 1 << i;
    free -= 1;
    if (mate >= 0) { out.push([i, mate]); mask |= 1 << mate; free -= 1; left -= 1; }
  }
  return out;
};

// Tüm artı toplar yeniden dağıtılır: her biri en az floor(N/14), en fazla ceil(N/14) kez. Ana sayılar ve sıra değişmez.
export const balanceColumns = (cols, rng = Math.random) => {
  if (cols.length > MAX_BALANCE) throw new RangeError(`En fazla ${MAX_BALANCE} kolon dengelenir`);
  const order = shuffle(cols.map((_, i) => i), rng); // eşit çözümler arasında seçim rastgele olsun
  const mixed = order.map((i) => cols[i]);
  const pairs = cols.length > BONUS_MAX ? bestPairs(mixed, cols.length - BONUS_MAX) : [];
  const paired = new Set(pairs.flat());
  const groups = [...pairs, ...mixed.map((_, i) => [i]).filter(([i]) => !paired.has(i))];
  const bonuses = shuffle(ALL_BONUSES, rng);
  const out = Array(cols.length);
  groups.forEach((g, k) => g.forEach((i) => { out[order[i]] = withBonus(mixed[i], bonuses[k], BY_BALANCE); }));
  return out;
};

// Optimize edilen kolonlar kupona nasıl girer. fill: mevcut kolonlar aynen kalır, yenilere en az kullanılan artı toplar verilir;
// değilse kuponun tamamı yeni kolonlardır ve artı toplar baştan dengelenir.
export const planOptimized = (current, picks, { fill, max, rng = Math.random }) =>
  (fill ? [...current, ...planAdd(current, picks, { balanced: true, max, rng }).accepted] : balanceColumns(picks, rng));

// Ana sayı dağılımı: en az / en çok kullanılan sayının adedi ve iki kolon arasındaki en yüksek ortak sayı
export const spread = (cols) => {
  const n = Array(34).fill(0);
  cols.forEach((c) => c.main_numbers.forEach((x) => { n[x - 1] += 1; }));
  let shared = 0;
  cols.forEach((a, i) => cols.slice(i + 1).forEach((b) => { shared = Math.max(shared, overlap(a, b)); }));
  return { min: Math.min(...n), max: Math.max(...n), shared };
};

// k farklı artı top, p3: en az bir kolonda 3+ ana sayı tutma ihtimali (backend'de tüm beşliler taranarak bulunur)
export const prizeChance = (k, p3) => k / BONUS_MAX + (1 - k / BONUS_MAX) * p3;
