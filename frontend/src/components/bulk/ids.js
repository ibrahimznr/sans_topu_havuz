export const MAX_IDS = 50000;

// Her oyunun ID listesi ayrı saklanır (Şans Topu için eski anahtar korunur)
export const STORE = { sanstopu: "bulk-lookup-ids", superloto: "bulk-lookup-ids-superloto" };
export const readIds = (game) => {
  try {
    const v = JSON.parse(localStorage.getItem(STORE[game]) || "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
};

// "5, 12 100-120" -> [5, 12, 100..120]; returns { ids, invalid }
export const parseIds = (text) => {
  const ids = [];
  const invalid = [];
  for (const tok of text.split(/[\s,;]+/).filter(Boolean)) {
    const range = tok.match(/^(\d+)-(\d+)$/);
    if (range) {
      const [a, b] = [Number(range[1]), Number(range[2])].sort((x, y) => x - y);
      for (let i = a; i <= b && ids.length <= MAX_IDS; i++) ids.push(i);
    } else if (/^\d+$/.test(tok)) {
      ids.push(Number(tok));
    } else {
      invalid.push(tok);
    }
  }
  return { ids, invalid };
};

// appends new ids keeping order and skipping duplicates
export const mergeIds = (current, incoming) => {
  const seen = new Set(current);
  const out = [...current];
  for (const i of incoming) {
    if (!seen.has(i) && out.length < MAX_IDS) {
      seen.add(i);
      out.push(i);
    }
  }
  return out;
};
