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
