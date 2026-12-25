import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { iddaaApi, errorText } from "@/lib/api";
import { useCoupon } from "@/context/CouponContext";

// Bahis türleri backend/iddaa_routes.py MARKETS ile aynı olmalı
const R = ["1", "X", "2"];
export const MARKETS = [
  { id: "MS", label: "Maç Sonucu", picks: R },
  { id: "CS", label: "Çifte Şans", picks: ["1X", "12", "X2"] },
  { id: "AU15", label: "1,5 Alt / Üst", picks: ["Alt", "Üst"] },
  { id: "AU25", label: "2,5 Alt / Üst", picks: ["Alt", "Üst"] },
  { id: "AU35", label: "3,5 Alt / Üst", picks: ["Alt", "Üst"] },
  { id: "KG", label: "Karşılıklı Gol", picks: ["Var", "Yok"] },
  { id: "IY", label: "İlk Yarı Sonucu", picks: R },
  { id: "IYMS", label: "İlk Yarı / Maç Sonucu", picks: R.flatMap((a) => R.map((b) => `${a}/${b}`)) },
  { id: "TG", label: "Toplam Gol", picks: ["0-1", "2-3", "4-5", "6+"] },
];
export const CUSTOM = "DIGER";
export const marketLabel = (id) => MARKETS.find((m) => m.id === id)?.label || "Diğer";

export const MAX_SELECTIONS = 20;

export const STATES = {
  won: { label: "Tuttu", cls: "bg-emerald-500/15 border-emerald-500/40 text-emerald-300" },
  lost: { label: "Tutmadı", cls: "bg-rose-500/15 border-rose-500/40 text-rose-300" },
  void: { label: "İptal", cls: "bg-slate-800/70 border-slate-700 text-slate-300" },
  pending: { label: "Bekliyor", cls: "bg-amber-500/10 border-amber-500/30 text-amber-300" },
};
export const COUPON_STATES = {
  won: { ...STATES.won, label: "Kazandı" },
  lost: { ...STATES.lost, label: "Kaybetti" },
  void: STATES.void,
  pending: { ...STATES.pending, label: "Sonuç bekleniyor" },
};

export const fmtOdd = (n) => Number(n).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const fmtMoney = (n) => `${fmtOdd(n)} TL`;
export const fmtWhen = (m) => [m.match_date?.split("-").reverse().join("."), m.match_time].filter(Boolean).join(" ");

// "1,85" ya da "1.85" → 1.85; sayı değilse null
export const parseDecimal = (text) => {
  const t = String(text ?? "").trim().replace(",", ".");
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null;
};

// Kullanıcının maçları ve kuponları; istekler giriş ister
export const useIddaa = () => {
  const { user, authReady, logout } = useCoupon();
  const [matches, setMatches] = useState([]);
  const [coupons, setCoupons] = useState([]);
  const [loading, setLoading] = useState(false);
  const userId = user?.id;

  const fail = useCallback((err, fallback) => {
    if (err.response?.status === 401) logout("Oturumunuz kapandı, lütfen yeniden giriş yapın.");
    else toast.error(errorText(err, fallback));
  }, [logout]);

  const reload = useCallback(async () => {
    if (!userId) { setMatches([]); setCoupons([]); return; }
    setLoading(true);
    try {
      const [m, c] = await Promise.all([iddaaApi.get("/matches"), iddaaApi.get("/coupons")]);
      setMatches(m.data);
      setCoupons(c.data);
    } catch (err) {
      fail(err, "Maçlar yüklenemedi");
    } finally {
      setLoading(false);
    }
  }, [userId, fail]);

  useEffect(() => { reload(); }, [reload]);

  // Değişikliği gönderir, listeyi tazeler; başarısızsa null döner
  const send = async (method, path, body, { ok, error }) => {
    try {
      const { data } = await iddaaApi.request({ method, url: path, data: body });
      if (ok) toast.success(ok);
      await reload();
      return data;
    } catch (err) {
      fail(err, error);
      return null;
    }
  };

  return { user, authReady, matches, coupons, loading, reload, send, fail };
};
