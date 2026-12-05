import axios from "axios";

const api = axios.create({ baseURL: `${process.env.REACT_APP_BACKEND_URL}/api/kombinasyonlar` });

export const idApi = axios.create({ baseURL: `${process.env.REACT_APP_BACKEND_URL}/api/id-generator` });

export const drawApi = axios.create({ baseURL: `${process.env.REACT_APP_BACKEND_URL}/api/draws` });

export const backtestApi = axios.create({ baseURL: `${process.env.REACT_APP_BACKEND_URL}/api/backtest` });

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
