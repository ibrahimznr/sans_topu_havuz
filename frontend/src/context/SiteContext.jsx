import { createContext, useContext, useEffect, useState } from "react";
import { siteApi, setTracking, track } from "@/lib/site";

const EMPTY = { banners: [], stories: [], campaigns: [], legal: [], settings: { registration_open: true, visitor_tracking: false, sanstopu_column_price: 15 } };
const SiteContext = createContext(EMPTY);

// Yönetim panelinden gelen içerik; okunamazsa site içeriksiz çalışmaya devam eder
export const SiteProvider = ({ page, children }) => {
  const [site, setSite] = useState(EMPTY);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    siteApi.get("/home").then(({ data }) => { setTracking(data.settings.visitor_tracking); setSite(data); }).catch(() => {}).finally(() => setReady(true));
  }, []);

  useEffect(() => { if (ready) track("view", { page }); }, [ready, page]);

  useEffect(() => {
    const ping = () => { if (!document.hidden) track("ping"); };
    const leave = () => track("leave");
    const timer = setInterval(ping, 30000);
    document.addEventListener("visibilitychange", ping);
    window.addEventListener("pagehide", leave);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", ping); window.removeEventListener("pagehide", leave); };
  }, []);

  return <SiteContext.Provider value={site}>{children}</SiteContext.Provider>;
};

export const useSite = () => useContext(SiteContext);
