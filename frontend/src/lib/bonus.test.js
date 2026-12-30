import { ALL_BONUSES, balanceColumns, bonusCounts, isBalanced, missingBonuses, overlap, planAdd, planOptimized, prizeChance, spread, takenBonuses, withBonus } from "./bonus";

const TOTAL = 278256;
// backend/tests/test_balanced_bonus.py ile aynı 20 beşli; sayı orada tüm çekilişler tek tek sayılarak doğrulanır
const FIVES = Array.from({ length: 20 }, (_, i) => Array.from({ length: 5 }, (_, j) => ((i * 7 + j * ((i % 5) + 2) + j * j) % 34) + 1).sort((a, b) => a - b));
const FIVES_COUNT = 74437;
const cols = (n, bonus = (i) => (i % 5) + 1) => FIVES.slice(0, n).map((m, i) => ({ main_numbers: m, bonus_number: bonus(i) }));
const k = (list) => 14 - missingBonuses(list).length;
const mains = (list) => JSON.stringify(list.map((c) => c.main_numbers));
const sharedTotal = (list) => list.reduce((s, a, i) => s + list.slice(i + 1).reduce((t, b) => t + (a.bonus_number === b.bonus_number ? overlap(a, b) : 0), 0), 0);
const seeded = (seed) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const REPEAT = 25;

test("20 kolon: 14 farklı artı top, 8'i 1 kez, 6'sı 2 kez, ihtimal %100", () => {
  const extras = new Set();
  for (let r = 0; r < REPEAT; r++) {
    const before = cols(20);
    const copy = JSON.stringify(before);
    const out = balanceColumns(before);
    const n = bonusCounts(out).slice(1);
    expect(k(out)).toBe(14);
    expect(n.filter((x) => x === 1)).toHaveLength(8);
    expect(n.filter((x) => x === 2)).toHaveLength(6);
    expect(prizeChance(k(out), 0)).toBe(1);
    expect(mains(out)).toBe(mains(before)); // ana sayılar ve sıra birebir aynı
    expect(JSON.stringify(before)).toBe(copy); // girdi değişmez, Geri Al için
    expect(sharedTotal(out)).toBe(0);
    extras.add(n.join());
  }
  expect(extras.size).toBeGreaterThan(REPEAT / 2); // fazladan kullanılanlar her seferinde aynı değil
});

test("14 kolon: hepsi farklı, ihtimal %100", () => {
  const out = balanceColumns(cols(14));
  expect(k(out)).toBe(14);
  expect(isBalanced(out)).toBe(true);
  expect(prizeChance(k(out), 0)).toBe(1);
});

test("1-20 kolonun hepsinde floor/ceil kuralı ve ana sayılar korunur", () => {
  for (let n = 1; n <= 20; n++) {
    const out = balanceColumns(cols(n));
    expect(isBalanced(out)).toBe(true);
    expect(mains(out)).toBe(mains(cols(n)));
  }
});

test("1 kolonun ihtimali yaklaşık %8,55", () => {
  expect(prizeChance(1, 4206 / TOTAL) * 100).toBeCloseTo(8.55, 2);
});

test("aynı 20 beşli, 9 farklı artı top: formülün k=9 sonucu", () => {
  const list = cols(20, (i) => (i % 9) + 1);
  expect(k(list)).toBe(9);
  expect(prizeChance(k(list), FIVES_COUNT / TOTAL)).toBeCloseTo(9 / 14 + (5 / 14) * (FIVES_COUNT / TOTAL), 12);
});

test("aynı artı topu alanların ortak sayısı en az: kaba kuvvetle aynı", () => {
  const rng = seeded(7);
  for (let r = 0; r < 8; r++) {
    // 1-9 arası sayılar: örtüşme kaçınılmaz. 16 kolon → 2 çift
    const seen = new Set();
    while (seen.size < 16) seen.add([1, 2, 3, 4, 5, 6, 7, 8, 9].sort(() => rng() - 0.5).slice(0, 5).sort().join());
    const list = [...seen].map((x) => ({ main_numbers: x.split(",").map(Number), bonus_number: 1 }));
    let best = 99;
    for (let a = 0; a < 16; a++) for (let b = a + 1; b < 16; b++) for (let c = a + 1; c < 16; c++) for (let d = c + 1; d < 16; d++) {
      if (c !== b && d !== b) best = Math.min(best, overlap(list[a], list[b]) + overlap(list[c], list[d]));
    }
    expect(sharedTotal(balanceColumns(list, rng))).toBe(best);
  }
});

test("en zor durumda da hızlı ve aynı beşliye aynı artı top verilmez", () => {
  const hard = Array.from({ length: 20 }, (_, i) => ({ main_numbers: [1, 2, 3, 4, i + 5], bonus_number: 1 }));
  const t = Date.now();
  expect(sharedTotal(balanceColumns(hard))).toBe(24);
  expect(Date.now() - t).toBeLessThan(1500);
  const twins = [...cols(6), ...ALL_BONUSES.map((b) => ({ main_numbers: [30, 31, 32, 33, 34], bonus_number: b }))];
  const out = balanceColumns(twins);
  expect(new Set(out.map((c) => `${c.main_numbers}+${c.bonus_number}`)).size).toBe(20);
  expect(takenBonuses(out, 19).size).toBe(13);
});

test("anahtar kapalı: eski ekleme davranışı birebir aynı", () => {
  const old = (current, add) => { // özellikten önceki kod
    const key = (c) => `${c.main_numbers.join("-")}+${c.bonus_number}`;
    const have = new Set(current.map(key));
    const fresh = [];
    for (const c of add) { if (!have.has(key(c))) { have.add(key(c)); fresh.push(c); } }
    return { accepted: fresh.slice(0, Math.max(0, 20 - current.length)), freshCount: fresh.length };
  };
  const all = cols(20);
  for (const [cur, add] of [[[], all], [all.slice(0, 5), all], [all, all], [all.slice(0, 15), [...all.slice(10), ...cols(10, () => 14)]], [[], [all[0], all[0]]]]) {
    expect(planAdd(cur, add, { balanced: false, max: 20 })).toEqual(old(cur, add));
  }
});

test("anahtar açık: en az kullanılan artı top verilir, eski kolonlar değişmez", () => {
  for (let r = 0; r < REPEAT; r++) {
    const { accepted } = planAdd([], cols(20), { balanced: true, max: 20 });
    expect(isBalanced(accepted)).toBe(true);
    expect(mains(accepted)).toBe(mains(cols(20)));
  }
  const current = cols(13, (i) => i + 1);
  const copy = JSON.stringify(current);
  const { accepted } = planAdd(current, [cols(20)[15]], { balanced: true, max: 20 });
  expect(accepted[0].bonus_number).toBe(14); // tek kullanılmayan
  expect(JSON.stringify(current)).toBe(copy);
  // Artı topu değişmiş olsa da aynı havuz kolonu ikinci kez eklenmez
  const again = planAdd(accepted, [cols(20)[15]], { balanced: true, max: 20 });
  expect(again).toEqual({ accepted: [], freshCount: 0 });
});

test("etiket: yalnızca havuzdakinden farklıysa", () => {
  const c = { main_numbers: [1, 2, 3, 4, 5], bonus_number: 3 };
  expect(withBonus(c, 3, "dengeli")).toEqual(c);
  const hand = withBonus(withBonus(c, 9, "dengeli"), 11, "elle");
  expect(hand).toEqual({ ...c, bonus_number: 11, source_bonus: 3, bonus_by: "elle" });
  expect(withBonus(hand, 3, "elle")).toEqual(c); // havuzdaki değere dönünce etiket kalkar
});

test("kolon silinince denge bozulursa anlaşılır", () => {
  const out = balanceColumns(cols(20));
  const once = out.findIndex((c) => bonusCounts(out)[c.bonus_number] === 1);
  expect(isBalanced(out.filter((_, i) => i !== once))).toBe(false);
  expect(isBalanced([])).toBe(true);
});

test("optimize, kuponu değiştir: 20 benzersiz beşli, 14 farklı artı top, ihtimal %100", () => {
  const picks = cols(20, (i) => (i % 3) + 1);
  const out = planOptimized(cols(5), picks, { fill: false, max: 20 });
  expect(new Set(out.map((c) => c.main_numbers.join())).size).toBe(20);
  expect(k(out)).toBe(14);
  expect(prizeChance(k(out), 0)).toBe(1);
  expect(mains(out)).toBe(mains(picks));
});

test("optimize, boş yerleri tamamla: eski kolonlar birebir aynı, yeniler dengeli", () => {
  const current = [...cols(6, (i) => i + 1), withBonus(cols(7)[6], 9, "elle")];
  const copy = JSON.stringify(current);
  const out = planOptimized(current, cols(20, () => 3).slice(7), { fill: true, max: 20 });
  expect(out).toHaveLength(20);
  expect(JSON.stringify(out.slice(0, 7))).toBe(copy);
  expect(JSON.stringify(current)).toBe(copy);
  expect(k(out)).toBe(14);
  expect(isBalanced(out)).toBe(true);
});

test("karne: sayı kullanımı ve en yüksek ortak sayı", () => {
  const c = (...m) => ({ main_numbers: m, bonus_number: 1 });
  expect(spread([c(1, 2, 3, 4, 5), c(1, 2, 3, 6, 7), c(1, 10, 11, 12, 13)])).toEqual({ min: 0, max: 3, shared: 3 });
  expect(spread([c(1, 2, 3, 4, 5)]).shared).toBe(0);
});
