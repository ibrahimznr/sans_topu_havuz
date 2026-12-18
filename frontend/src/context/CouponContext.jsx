import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { authApi, couponApi, errorText, downloadBlob, TOKEN_KEY } from "@/lib/api";

const DRAFT_KEY = "coupon-draft";
const EMPTY_DRAFT = { id: null, name: "", columns: [] };
export const MAX_COLUMNS = 20;

// Kupon yalnızca kolonun sayılarını tutar; havuz ID'si kupona hiç girmez.
export const toColumn = (main, bonus) => ({ main_numbers: [...main].map(Number).sort((a, b) => a - b), bonus_number: Number(bonus) });
export const EXPORT_FORMATS = ["pdf", "png", "jpg"];

export const fileStem = (name) =>
  (name || "kupon").replace(/ı/g, "i").replace(/İ/g, "I").normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 60) || "kupon";

export const columnKey = (c) => `${c.main_numbers.join("-")}+${c.bonus_number}`;

const readDraft = () => {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_KEY));
    if (d && Array.isArray(d.columns)) return { id: d.id || null, name: d.name || "", columns: d.columns.map((c) => toColumn(c.main_numbers, c.bonus_number)) };
  } catch { /* bozuk kayıt: boş başla */ }
  return EMPTY_DRAFT;
};

const CouponContext = createContext(null);

export const CouponProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [draft, setDraft] = useState(readDraft);
  const [drafts, setDrafts] = useState([]);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => { localStorage.setItem(DRAFT_KEY, JSON.stringify(draft)); }, [draft]);

  const logout = useCallback((message) => {
    localStorage.removeItem(TOKEN_KEY);
    setUser(null);
    setDrafts([]);
    setDraft((d) => ({ ...d, id: null }));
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

  const addColumns = (cols) => {
    const have = new Set(draft.columns.map(columnKey));
    const fresh = [];
    for (const c of cols) {
      const k = columnKey(c);
      if (!have.has(k)) { have.add(k); fresh.push(c); }
    }
    const room = MAX_COLUMNS - draft.columns.length;
    const accepted = fresh.slice(0, Math.max(0, room));
    if (accepted.length) setDraft((d) => ({ ...d, columns: [...d.columns, ...accepted] }));
    if (fresh.length > accepted.length) toast.warning(`Bir kupona en fazla ${MAX_COLUMNS} kolon eklenebilir`);
    else if (!fresh.length) toast.info("Seçilen kolonlar zaten kuponda");
    else toast.success(`${accepted.length} kolon kupona eklendi`);
    if (accepted.length) setOpen(true);
    return accepted.length;
  };

  const removeColumn = (key) => setDraft((d) => ({ ...d, columns: d.columns.filter((c) => columnKey(c) !== key) }));
  const setName = (name) => setDraft((d) => ({ ...d, name }));
  const newDraft = () => setDraft(EMPTY_DRAFT);

  const saveDraft = async () => {
    if (!user) return false;
    setSaving(true);
    try {
      const body = { name: draft.name.trim() || null, columns: draft.columns };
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
    setDraft({ id: c.id, name: c.name, columns: c.columns.map((x) => toColumn(x.main_numbers, x.bonus_number)) });
  };

  const deleteDraft = async (c) => {
    try {
      await couponApi.delete(`/${c.id}`);
      if (draft.id === c.id) setDraft((d) => ({ ...d, id: null }));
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
      const body = { name: draft.name.trim() || null, columns: draft.columns };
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
    draft, drafts, open, setOpen, saving,
    addColumns, removeColumn, setName, newDraft, saveDraft, openDraft, deleteDraft, exportCoupon, shareDraft, unshareDraft,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [user, authReady, draft, drafts, open, saving]);

  return <CouponContext.Provider value={value}>{children}</CouponContext.Provider>;
};

export const useCoupon = () => useContext(CouponContext);
