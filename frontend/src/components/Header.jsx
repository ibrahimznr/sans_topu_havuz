import { Trash2, Loader2, Menu } from "lucide-react";
import { TABS } from "@/components/Sidebar";
import ThemeToggle from "@/components/ThemeToggle";

const Header = ({ total, onClear, clearing, tab, onMenu, theme, onToggleTheme }) => {
  const current = TABS.find((t) => t.id === tab);
  return (
    <header data-testid="app-header" className="sticky top-0 z-30 glass border-b border-slate-800/80">
      <div className="px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button data-testid="sidebar-open-mobile" onClick={onMenu} className="md:hidden p-2 -ml-2 rounded-md text-slate-300 hover:text-amber-300" aria-label="Menüyü aç">
            <Menu className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <p data-testid="current-page-title" className="font-display font-bold text-slate-50 truncate">{current.label}</p>
            <p className="text-[11px] text-slate-500 truncate">{current.desc}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 sm:gap-3">
          <span data-testid="db-status-badge" className="hidden sm:inline-flex items-center gap-2 text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-full px-3 py-1">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-60" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
            </span>
            MongoDB Aktif
          </span>
          {tab === "sans" && (
            <button data-testid="clear-cache-button" onClick={onClear} disabled={clearing || total === 0} className="btn btn-danger" aria-label="Önbelleği Temizle">
              {clearing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
              <span className="hidden xl:inline">Önbelleği Temizle</span>
            </button>
          )}
          <ThemeToggle theme={theme} onToggle={onToggleTheme} />
        </div>
      </div>
    </header>
  );
};

export default Header;
