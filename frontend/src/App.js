import { useEffect, useState, useCallback } from "react";
import "@/App.css";
import { Toaster, toast } from "sonner";
import api from "@/lib/api";
import Header from "@/components/Header";
import { useTheme } from "@/lib/theme";
import Sidebar, { TABS } from "@/components/Sidebar";
import ComingSoonPage from "@/components/ComingSoonPage";
import Hero from "@/components/Hero";
import IdSearch from "@/components/IdSearch";
import FilterPanel from "@/components/FilterPanel";
import Samples from "@/components/Samples";
import ExportRules from "@/components/ExportRules";
import IdGeneratorPage from "@/components/idgen/IdGeneratorPage";
import DrawsPage from "@/components/draws/DrawsPage";
import BulkLookupPage from "@/components/bulk/BulkLookupPage";
import BacktestPage from "@/components/backtest/BacktestPage";
import SuperLotoPage from "@/components/superloto/SuperLotoPage";
import DashboardPage from "@/components/dashboard/DashboardPage";
import GamesDashboardPage from "@/components/dashboard/GamesDashboardPage";
import IddaaPage from "@/components/iddaa/IddaaPage";
import IddaaResultsPage from "@/components/iddaa/IddaaResultsPage";
import PlayLogPage from "@/components/plays/PlayLogPage";
import CouponDock from "@/components/coupon/CouponDock";
import { SiteProvider, useSite } from "@/context/SiteContext";
import SiteFooter from "@/components/site/SiteFooter";
import { CouponProvider } from "@/context/CouponContext";
import { confirmAction } from "@/components/ConfirmBar";

const EMPTY = { total_combinations: 0, unique_five_combos: 0, generated_at: null };

const Announcement = () => {
  const { settings } = useSite();
  return settings.announcement ? <p data-testid="site-announcement" className="bg-amber-500 px-4 py-2 text-center text-sm font-semibold text-ink break-words">{settings.announcement}</p> : null;
};

function App() {
  const { theme, toggle: toggleTheme } = useTheme();
  const [stats, setStats] = useState(EMPTY);
  const [generating, setGenerating] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  const [tab, setTab] = useState("dashboard");
  const [menuOpen, setMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem("sidebar-collapsed") === "1");
  const toggleCollapsed = () => setCollapsed((c) => { localStorage.setItem("sidebar-collapsed", c ? "0" : "1"); return !c; });

  const loadStats = useCallback(async () => {
    try {
      const { data } = await api.get("/stats");
      setStats(data);
    } catch {
      toast.error("Sunucuya bağlanılamadı");
    }
  }, []);

  useEffect(() => { loadStats(); }, [loadStats]);

  const generate = async () => {
    setGenerating(true);
    try {
      const { data } = await api.post("/generate", { num_combinations: 278256 });
      toast.success(data.message);
      await loadStats();
      setResetKey((k) => k + 1);
    } catch (e) {
      toast.error(e.response?.data?.detail || "Kombinasyon üretilirken hata oluştu");
    } finally {
      setGenerating(false);
    }
  };

  const clear = async () => {
    const ok = await confirmAction({
      title: "Şans Topu havuzu silinsin mi?",
      message: "278.256 kombinasyonun tamamı silinir; yeniden üretilen havuzda ID'ler değişir.",
      confirmText: "Havuzu Sil",
    });
    if (!ok) return;
    setClearing(true);
    try {
      const { data } = await api.post("/clear");
      toast.success(data.message);
      setStats(EMPTY);
      setResetKey((k) => k + 1);
    } catch {
      toast.error("Önbellek temizlenirken hata oluştu");
    } finally {
      setClearing(false);
    }
  };

  const total = stats.total_combinations;

  return (
    <SiteProvider page={tab}>
    <CouponProvider>
    <div className="app-bg min-h-screen text-slate-200 flex">
      <Toaster theme={theme} position="top-right" richColors />
      <Sidebar tab={tab} onTab={setTab} collapsed={collapsed} onToggle={toggleCollapsed} mobileOpen={menuOpen} onClose={() => setMenuOpen(false)} />
      <div className="flex-1 min-w-0">
      <Header tab={tab} onTab={setTab} onMenu={() => setMenuOpen(true)} theme={theme} onToggleTheme={toggleTheme} />
      <Announcement />
      {TABS.find((t) => t.id === tab)?.soon ? <ComingSoonPage key={tab} tab={TABS.find((t) => t.id === tab)} /> : tab === "dashboard" ? <DashboardPage onTab={setTab} /> : tab === "gamesdash" ? <GamesDashboardPage onTab={setTab} /> : tab === "harcama" ? <PlayLogPage /> : tab === "ids" ? <IdGeneratorPage /> : tab === "draws" ? <DrawsPage /> : tab === "bulk" ? <BulkLookupPage total={total} /> : tab === "test" ? <BacktestPage /> : tab === "superloto" ? <SuperLotoPage /> : tab === "iddaa" ? <IddaaPage onResults={() => setTab("iddaaresults")} /> : tab === "iddaaresults" ? <IddaaResultsPage onMatches={() => setTab("iddaa")} /> : (
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-20 space-y-6">
        <Hero stats={stats} onGenerate={generate} generating={generating} onClear={clear} clearing={clearing} />
        <IdSearch total={total} resetKey={resetKey} />
        <FilterPanel total={total} resetKey={resetKey} />
        <Samples total={total} resetKey={resetKey} />
        <ExportRules total={total} />
      </main>
      )}
      <SiteFooter />
      </div>
      <CouponDock onTab={setTab} />
    </div>
    </CouponProvider>
    </SiteProvider>
  );
}

export default App;
