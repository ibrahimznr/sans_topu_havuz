import axios from "axios";

const api = axios.create({ baseURL: `${process.env.REACT_APP_BACKEND_URL}/api/kombinasyonlar` });

export const drawApi = axios.create({ baseURL: `${process.env.REACT_APP_BACKEND_URL}/api/draws` });

export const backtestApi = axios.create({ baseURL: `${process.env.REACT_APP_BACKEND_URL}/api/backtest` });

export const superLotoApi = axios.create({ baseURL: `${process.env.REACT_APP_BACKEND_URL}/api/superloto` });

export const superLotoDrawApi = axios.create({ baseURL: `${process.env.REACT_APP_BACKEND_URL}/api/superloto/draws` });

export const TOKEN_KEY = "auth-token";

const withAuth = (instance) => {
  instance.interceptors.request.use((config) => {
    const token = localStorage.getItem(TOKEN_KEY);
    if (token) config.headers.Authorization = `Bearer ${token}`;
    return config;
  });
  return instance;
};

// Oturum açıksa gönderilir: mola kuralı sunucuda uygulanır
export const idApi = withAuth(axios.create({ baseURL: `${process.env.REACT_APP_BACKEND_URL}/api/id-generator` }));

export const authApi = withAuth(axios.create({ baseURL: `${process.env.REACT_APP_BACKEND_URL}/api/auth` }));

export const couponApi = withAuth(axios.create({ baseURL: `${process.env.REACT_APP_BACKEND_URL}/api/coupons` }));

export const playApi = withAuth(axios.create({ baseURL: `${process.env.REACT_APP_BACKEND_URL}/api/plays` }));

export const iddaaApi = withAuth(axios.create({ baseURL: `${process.env.REACT_APP_BACKEND_URL}/api/iddaa` }));
export const sharedIddaaApi = axios.create({ baseURL: `${process.env.REACT_APP_BACKEND_URL}/api/iddaa/shared` });
export const iddaaShareUrl = (token) => `${window.location.origin}/?iddaa=${encodeURIComponent(token)}`;

// Paylaşılan kupon: giriş gerektirmez, Authorization eklenmez
export const sharedApi = axios.create({ baseURL: `${process.env.REACT_APP_BACKEND_URL}/api/coupons/shared` });
export const shareUrl = (token) => `${window.location.origin}/?kupon=${encodeURIComponent(token)}`;

export const errorText = (err, fallback) => {
  const d = err?.response?.data?.detail;
  if (Array.isArray(d)) return (d[0]?.msg || fallback).replace("Value error, ", "");
  return d || fallback;
};

export const fmt = (n) => Number(n).toLocaleString("tr-TR");

export const fmtMean = (n) =>
  n === null || n === undefined ? "—" : Number(n).toLocaleString("tr-TR", { minimumFractionDigits: 4, maximumFractionDigits: 6 });

export const downloadBlob = (blob, filename) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
};

export default api;
