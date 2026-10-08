import axios from "axios";

const api = axios.create({ baseURL: `${process.env.REACT_APP_BACKEND_URL}/api/kombinasyonlar` });

export const fmt = (n) => Number(n).toLocaleString("tr-TR");

export default api;
