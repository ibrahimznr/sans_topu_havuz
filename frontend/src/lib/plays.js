export const PLAY_GAMES = [
  { id: "kazikazan", label: "Kazı Kazan" }, { id: "iddaa", label: "İddaa" }, { id: "millipiyango", label: "Milli Piyango" },
  { id: "sayisal", label: "Çılgın Sayısal Loto" }, { id: "onnumara", label: "On Numara" }, { id: "superloto", label: "Süper Loto" },
  { id: "sanstopu", label: "Şans Topu" }, { id: "diger", label: "Diğer" },
];
export const OFFICIAL_NOTE = "Kesin sonuç için biletinizi resmi kanaldan sorgulayın.";
export const MONTHS = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];

// Günün tarihi her zaman Türkiye saatine göre (YYYY-AA-GG)
export const todayTR = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Istanbul" });
export const monthLabel = (m) => `${MONTHS[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`;

// İkramiye kategorileri: anahtar sunucudakiyle aynı, ekranda "5+0" yerine "5"
export const PRIZE_TIERS = ["5+1", "5+0", "4+1", "4+0", "3+1", "3+0", "2+1", "1+1", "0+1"];
export const tierLabel = (t) => t.replace("+0", "");

// Kesinleşmemiş kayıtlar için açıklama; hepsi kesinse null
export const pendingText = (t) => {
  if (!t?.pending) return null;
  const s = t.pending_states || {};
  const parts = [
    s.cekilis_bekleniyor && `${s.cekilis_bekleniyor} kaydın çekilişi bekleniyor`,
    s.tutar_bekleniyor && `${s.tutar_bekleniyor} kaydın ikramiye tutarı bekleniyor`,
    s.kazanc_girilmedi && `${s.kazanc_girilmedi} kaydın kazancı girilmedi`,
  ].filter(Boolean);
  return `Henüz kesin değil: ${parts.join(", ")}.`;
};

export const fmtMoment = (iso) => new Date(iso).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

// Limit bilgisi: %50, %80 ve %100 eşiklerinde
export const levelText = (g) => {
  if (!g?.level) return null;
  if (g.locked) return "Aylık limitiniz doldu. Yeni kupon oluşturma ay sonuna kadar kapalı.";
  return `Aylık limit kullanımı: %${Math.floor(g.percent)}.`;
};

// Bu tutar eklenirse bu ayın limiti dolar mı (kayıt yine de yapılabilir, yalnızca bilgi verilir)
export const fillsLimit = (g, date, amount) => !!g && g.limit != null && !g.locked && date.slice(0, 7) === g.month && amount > 0 && g.spent + amount >= g.limit;
export const FILLS_TEXT = "Bu kayıtla aylık limitiniz doluyor. Yeni kupon oluşturma ay sonuna kadar kapanır.";
