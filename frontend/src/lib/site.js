import axios from "axios";
import { TOKEN_KEY } from "@/lib/api";

const ROOT = process.env.REACT_APP_BACKEND_URL;

export const siteApi = axios.create({ baseURL: `${ROOT}/api/site` });
siteApi.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  // Oturum yalnızca kampanya katılımında gönderilir; ziyaret kaydı kimliksizdir
  if (token && /campaigns/.test(config.url)) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

export const mediaUrl = (id) => `${ROOT}/api/site/media/${id}`;
export const legalUrl = (kind) => `/?metin=${kind}`;

// Yazı her zaman beyaz: tonlar okunurluk için koyu seçildi
export const THEMES = {
  amber: { label: "Kehribar", bg: "linear-gradient(135deg,#78350f,#b45309)" },
  blue: { label: "Mavi", bg: "linear-gradient(135deg,#1e3a8a,#2563eb)" },
  emerald: { label: "Yeşil", bg: "linear-gradient(135deg,#064e3b,#047857)" },
  rose: { label: "Kırmızı", bg: "linear-gradient(135deg,#881337,#be123c)" },
  violet: { label: "Mor", bg: "linear-gradient(135deg,#4c1d95,#7c3aed)" },
  slate: { label: "Gri", bg: "linear-gradient(135deg,#0f172a,#475569)" },
};

// "tab:superloto" site içi sayfa, diğerleri yeni sekmede dış adres
export const followLink = (link, onTab) => {
  if (!link) return;
  if (link.startsWith("tab:")) onTab(link.slice(4));
  else window.open(link, "_blank", "noopener,noreferrer");
};

/* ---- Kimliksiz ziyaret kaydı: anahtar rastgeledir ve sekme kapanınca biter ---- */
const SID_KEY = "visit-sid";
const sid = () => {
  let v = sessionStorage.getItem(SID_KEY);
  if (!v) {
    v = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
    sessionStorage.setItem(SID_KEY, v);
  }
  return v;
};
const state = { on: false, page: "dashboard" };
export const setTracking = (on) => { state.on = on; };
export const track = (kind, { page, ref } = {}) => {
  if (page) state.page = page;
  if (!state.on) return;
  const body = { sid: sid(), kind, page: state.page, member: !!localStorage.getItem(TOKEN_KEY), ...(ref ? { ref } : {}) };
  // keepalive: sekme kapanırken de gider
  fetch(`${ROOT}/api/site/track`, { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => {});
};
