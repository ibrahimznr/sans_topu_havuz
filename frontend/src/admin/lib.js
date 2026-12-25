import { useCallback, useEffect, useRef, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { TABS } from "@/components/Sidebar";
import { errorText } from "@/lib/api";

// Panel oturumu siteninkinden ayrıdır ve sekme kapanınca biter
export const ADMIN_TOKEN = "admin-token";
export const adminApi = axios.create({ baseURL: `${process.env.REACT_APP_BACKEND_URL}/api/admin` });
adminApi.interceptors.request.use((c) => { c.headers.Authorization = `Bearer ${sessionStorage.getItem(ADMIN_TOKEN) || ""}`; return c; });
adminApi.interceptors.response.use((r) => r, (err) => {
  if ([401, 403].includes(err.response?.status) && sessionStorage.getItem(ADMIN_TOKEN)) {
    sessionStorage.removeItem(ADMIN_TOKEN);
    window.dispatchEvent(new Event("admin-logout"));
  }
  return Promise.reject(err);
});

export const PAGES = TABS.filter((t) => !t.soon);
export const pageLabel = (id) => TABS.find((t) => t.id === id)?.label || id;
export const GAME_LABELS = { sanstopu: "Şans Topu", superloto: "Süper Loto", iddaa: "İddaa" };

export const when = (iso) => (iso ? new Date(iso).toLocaleString("tr-TR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");
export const ago = (iso) => {
  const s = Math.max(0, Math.round((Date.now() - new Date(iso)) / 1000));
  return s < 10 ? "şimdi" : s < 60 ? `${s} sn önce` : s < 3600 ? `${Math.floor(s / 60)} dk önce` : `${Math.floor(s / 3600)} sa önce`;
};
// <input type="datetime-local"> yerel saat ister, sunucu UTC saklar
export const toLocal = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
export const fromLocal = (v) => (v ? new Date(v).toISOString() : null);

// Liste yükler; every verilirse sekme açıkken yeniler. Geç gelen eski yanıt yenisinin üstüne yazmaz.
export const useLoad = (path, every = 0) => {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const seq = useRef(0);
  const reload = useCallback(async (quiet = false) => {
    const my = ++seq.current;
    try {
      const r = await adminApi.get(path);
      if (my === seq.current) { setData(r.data); setFailed(false); }
    } catch (err) {
      if (my !== seq.current) return;
      setFailed(true);
      if (!quiet) toast.error(errorText(err, "Bilgiler yüklenemedi"));
    }
  }, [path]);
  useEffect(() => {
    setData(null);
    reload();
    const t = every && setInterval(() => { if (!document.hidden) reload(true); }, every);
    return () => { seq.current += 1; clearInterval(t); };
  }, [reload, every]);
  return { data, reload, failed };
};
