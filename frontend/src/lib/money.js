// "70,95", "1.234,56", "1.234" (binlik) ve "70.95" yazımlarını okur. Boş: null, okunamayan ya da negatif: NaN
export const parseMoney = (text) => {
  const t = String(text ?? "").replace(/\s|TL|₺/gi, "");
  if (!t) return null;
  const plain = t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : /^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, "") : t;
  return /^\d+(\.\d{1,2})?$/.test(plain) ? Number(plain) : NaN;
};

export const money = (v) => `${Number(v).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} TL`;

// Giriş alanında gösterim: 70.95 → "70,95"
export const moneyInput = (v) => (v == null ? "" : String(v).replace(".", ","));
