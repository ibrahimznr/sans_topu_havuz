import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { authApi, couponApi, errorText, downloadBlob, TOKEN_KEY } from "@/lib/api";
import { GAME_IDS, gameOf } from "@/lib/games";
import { BY_HAND, balanceColumns, planAdd, withBonus } from "@/lib/bonus";

// Her oyunun ayrı açık kuponu vardır (Şans Topu için eski anahtar korunur)
const DRAFT_KEYS = { sanstopu: "coupon-draft", superloto: "coupon-draft-superloto" };
const GAME_KEY = "coupon-game";
const BALANCED_KEY = "coupon-balanced-bonus"; // "0": kapalı; varsayılan açık
const EMPTY_DRAFT = { id: null, name: "", columns: [] };
export const MAX_COLUMNS = 20;

// Kupon yalnızca kolonun sayılarını tutar; havuz ID'si kupona hiç girmez. Süper Loto'da artı top yoktur.
export const toColumn = (main, bonus) => {
  const col = { main_numbers: [...main].map(Number).sort((a, b) => a - b) };
  if (bonus != null) col.bonus_number = Number(bonus);
  return col;
};
// Kayıtlı kolon: artı topu havuzdakinden farklıysa etiketi de korunur
const storedColumn = (c) => ({
  ...toColumn(c.main_numbers, c.bonus_number),
  ...(c.source_bonus != null && c.bonus_by ? { source_bonus: c.source_bonus, bonus_by: c.bonus_by } : {}),
});
export const EXPORT_FORMATS = ["pdf", "png", "jpg"];

export const fileStem = (name) =>
  (name || "kupon").replace(/ı/g, "i").replace(/İ/g, "I").normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 60) || "kupon";

export const columnKey = (c) => `${c.main_numbers.join("-")}${c.bonus_number != null ? `+${c.bonus_number}` : ""}`;

const readDraft = (game) => {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_KEYS[game]));
    if (d && Array.isArray(d.columns)) return { id: d.id || null, name: d.name || "", columns: d.columns.map(storedColumn) };
  } catch { /* bozuk kayıt: boş başla */ }
  return EMPTY_DRAFT;
};
const readAll = () => Object.fromEntries(GAME_IDS.map((g) => [g, readDraft(g)]));

export const signature = (columns) => columns.map(columnKey).join("|");

const CouponContext = createContext(null);

export const CouponProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [coupons, setCoupons] = useState(readAll); // oyun → açık kupon
  const [game, setGameState] = useState(() => gameOf(localStorage.getItem(GAME_KEY)).id);
  const [drafts, setDrafts] = useState([]);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [balanced, setBalancedState] = useState(() => localStorage.getItem(BALANCED_KEY) !== "0");
  const [undo, setUndo] = useState(null); // son dengeleme ya da optimize aktarımından önceki kolonlar
  const draft = coupons[game];

  // Etkin oyunun açık kuponunu günceller; target verilirse o oyunun kuponunu
  const setDraft = (upd, target = game) => setCoupons((all) => ({ ...all, [target]: typeof upd === "function" ? upd(all[target]) : upd }));
  const setGame = (g) => { localStorage.setItem(GAME_KEY, g); setGameState(g); };

  useEffect(() => {
    GAME_IDS.forEach((g) => localStorage.setItem(DRAFT_KEYS[g], JSON.stringify(coupons[g])));
  }, [coupons]);

  const logout = useCallback((message) => {
    localStorage.removeItem(TOKEN_KEY);
    setUser(null);
    setDrafts([]);
    setCoupons((all) => Object.fromEntries(Object.entries(all).map(([g, d]) => [g, { ...d, id: null }])));
    if (message) toast.info(message);
  }, []);

  const loadDrafts = useCallback(async () => {
    try {
      const { data } = await couponApi.get("");
      setDrafts(data);
    } catch (err) {
      if (err.response?.status === 401) logout("Oturumunuz kapandı, lütfen yeniden giriş yapın.");
      else toast.error(errorText(err, "Taslak kuponlar yüklenemedi"));
    }
  }, [logout]);

  useEffect(() => {
    if (!localStorage.getItem(TOKEN_KEY)) { setAuthReady(true); return; }
    authApi.get("/me")
      .then(({ data }) => setUser(data))
      .catch(() => localStorage.removeItem(TOKEN_KEY))
      .finally(() => setAuthReady(true));
  }, []);

  useEffect(() => { if (user) loadDrafts(); }, [user, loadDrafts]);

  const authenticate = async (mode, body) => {
    const { data } = await authApi.post(mode === "register" ? "/register" : "/login", body);
    localStorage.setItem(TOKEN_KEY, data.token);
    setUser(data.user);
    toast.success(mode === "register" ? "Hesabınız oluşturuldu" : "Giriş yapıldı");
  };

  const setBalanced = (on) => { localStorage.setItem(BALANCED_KEY, on ? "1" : "0"); setBalancedState(on); };

  // Kolonlar geldikleri oyunun açık kuponuna eklenir ve kutu o oyuna geçer
  const addColumns = (cols, target = "sanstopu") => {
    const current = coupons[target];
    if (target !== game) setGame(target);
    const { accepted, freshCount } = planAdd(current.columns, cols, { balanced: balanced && !!gameOf(target).bonusMax, max: MAX_COLUMNS });
    if (accepted.length) setDraft((d) => ({ ...d, columns: [...d.columns, ...accepted] }), target);
    if (freshCount > accepted.length) toast.warning(`Bir kupona en fazla ${MAX_COLUMNS} kolon eklenebilir`);
    else if (!freshCount) toast.info("Seçilen kolonlar zaten kuponda");
    else toast.success(`${accepted.length} kolon ${gameOf(target).label} kuponuna eklendi`);
    if (accepted.length) setOpen(true);
    return accepted.length;
  };

  // Şans Topu artı topları: yalnızca açık kupondaki kolonlar değişir
  const replaceColumns = (after) => {
    setUndo({ before: coupons.sanstopu.columns, after: signature(after) });
    setDraft((d) => ({ ...d, columns: after }), "sanstopu");
  };
  const balanceBonuses = () => replaceColumns(balanceColumns(coupons.sanstopu.columns));
  const canUndoBalance = !!undo && undo.after === signature(coupons.sanstopu.columns);
  const undoBalance = () => {
    if (!canUndoBalance) return;
    setDraft((d) => ({ ...d, columns: undo.before }), "sanstopu");
    setUndo(null);
  };
  const setBonus = (index, bonus) => setDraft((d) => ({ ...d, columns: d.columns.map((c, i) => (i === index ? withBonus(c, bonus, BY_HAND) : c)) }), "sanstopu");

  const removeColumn = (key) => setDraft((d) => ({ ...d, columns: d.columns.filter((c) => columnKey(c) !== key) }));
  const setName = (name) => setDraft((d) => ({ ...d, name }));
  const newDraft = () => setDraft(EMPTY_DRAFT);

  // Dışarıdan aktarılan kupon: o oyunun açık kuponunun yerine yeni, kaydedilmemiş kupon açılır
  const importCoupon = (target, name, columns) => {
    const seen = new Set();
    const unique = columns.filter((c) => !seen.has(columnKey(c)) && seen.add(columnKey(c)));
    setDraft({ id: null, name: name.trim().slice(0, 80), columns: unique.slice(0, MAX_COLUMNS) }, target);
    setGame(target);
    toast.success(`${Math.min(unique.length, MAX_COLUMNS)} kolonla yeni ${gameOf(target).label} kuponu açıldı`);
  };

  const saveDraft = async () => {
    if (!user) return false;
    setSaving(true);
    try {
      const body = { name: draft.name.trim() || null, game, columns: draft.columns };
      const { data } = draft.id ? await couponApi.put(`/${draft.id}`, body) : await couponApi.post("", body);
      setDraft({ id: data.id, name: data.name, columns: data.columns });
      toast.success(draft.id ? "Taslak kupon güncellendi" : "Taslak kupon kaydedildi");
      loadDrafts();
      return true;
    } catch (err) {
      if (err.response?.status === 401) logout("Oturumunuz kapandı, lütfen yeniden giriş yapın.");
      else if (err.response?.status === 404 && draft.id) {
        setDraft((d) => ({ ...d, id: null }));
        toast.error("Bu taslak artık yok; tekrar kaydederseniz yeni taslak olarak eklenir.");
      } else toast.error(errorText(err, "Kupon kaydedilemedi"));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const openDraft = (c) => {
    const target = gameOf(c.game).id;
    setDraft({ id: c.id, name: c.name, columns: c.columns.map(storedColumn) }, target);
    setGame(target);
  };

  const deleteDraft = async (c) => {
    try {
      await couponApi.delete(`/${c.id}`);
      setCoupons((all) => Object.fromEntries(Object.entries(all).map(([g, d]) => [g, d.id === c.id ? { ...d, id: null } : d])));
      toast.success("Taslak kupon silindi");
      loadDrafts();
    } catch (err) {
      if (err.response?.status === 401) logout("Oturumunuz kapandı, lütfen yeniden giriş yapın.");
      else toast.error(errorText(err, "Taslak silinemedi"));
    }
  };

  // Salt okunur paylaşım bağlantısı: aynı kupon için hep aynı bağlantı; kaldırılınca eski bağlantı açılmaz.
  const setShareToken = (id, token) => setDrafts((list) => list.map((x) => (x.id === id ? { ...x, share_token: token } : x)));
  const shareDraft = async (c) => {
    try {
      const { data } = await couponApi.post(`/${c.id}/share`);
      setShareToken(c.id, data.share_token);
      return data.share_token;
    } catch (err) {
      if (err.response?.status === 401) logout("Oturumunuz kapandı, lütfen yeniden giriş yapın.");
      else toast.error(errorText(err, "Paylaşım bağlantısı oluşturulamadı"));
      return null;
    }
  };
  const unshareDraft = async (c) => {
    try {
      await couponApi.delete(`/${c.id}/share`);
      setShareToken(c.id, null);
      toast.success("Paylaşım kaldırıldı; eski bağlantı artık açılmaz");
    } catch (err) {
      if (err.response?.status === 401) logout("Oturumunuz kapandı, lütfen yeniden giriş yapın.");
      else toast.error(errorText(err, "Paylaşım kaldırılamadı"));
    }
  };

  // Kayıtlı taslak (coupon verilirse) ya da açık kuponun o anki hali dışa aktarılır; açık kupon için hiçbir şey kaydedilmez.
  // resultDrawId verilirse açık kuponun o çekilişe göre sonucu (isabetler renkli) dışa aktarılır.
  const exportCoupon = async (format, coupon = null, resultDrawId = null) => {
    if (!user) return false;
    try {
      const body = { name: draft.name.trim() || null, game, columns: draft.columns };
      const opts = { params: { format }, responseType: "blob" };
      const { data } = coupon
        ? await couponApi.get(`/${coupon.id}/export`, opts)
        : resultDrawId
          ? await couponApi.post("/result-export", { ...body, draw_id: resultDrawId }, opts)
          : await couponApi.post("/export", body, opts);
      const stem = fileStem(coupon ? coupon.name : draft.name || "kupon") + (resultDrawId ? "_sonuc" : "");
      downloadBlob(data, `${stem}.${format}`);
      toast.success(`${resultDrawId ? "Sonuç" : "Kupon"} ${format.toUpperCase()} olarak indirildi`);
      return true;
    } catch (err) {
      if (err.response?.status === 401) logout("Oturumunuz kapandı, lütfen yeniden giriş yapın.");
      else toast.error("Kupon dışa aktarılamadı");
      return false;
    }
  };

  const value = useMemo(() => ({
    user, authReady, authenticate, logout,
    draft, drafts, open, setOpen, saving, game, setGame, coupons,
    balanced, setBalanced, replaceColumns, balanceBonuses, canUndoBalance, undoBalance, setBonus,
    addColumns, removeColumn, setName, newDraft, importCoupon, saveDraft, openDraft, deleteDraft, exportCoupon, shareDraft, unshareDraft,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [user, authReady, coupons, game, drafts, open, saving, balanced, undo]);

  return <CouponContext.Provider value={value}>{children}</CouponContext.Provider>;
};

export const useCoupon = () => useContext(CouponContext);
