import { Dice5, Trash2, Loader2 } from "lucide-react";
import { fmt } from "@/lib/api";

const Header = ({ total, onClear, clearing }) => (
  <header data-testid="app-header" className="sticky top-0 z-30 glass border-b border-slate-800/80">
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
      <div className="flex items-center gap-3 min-w-0">
        <div className="p-2 rounded-lg bg-amber-500 text-slate-950 shrink-0">
          <Dice5 className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <p data-testid="app-title" className="font-display font-black tracking-tight text-slate-50 truncate">Şans Topu</p>
          <p className="text-[11px] text-slate-400 font-mono truncate">{fmt(total)} kolon</p>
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
        <button
          data-testid="clear-cache-button"
          onClick={onClear}
          disabled={clearing || total === 0}
          className="btn btn-danger"
        >
          {clearing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
          <span className="hidden sm:inline">Önbelleği Temizle</span>
        </button>
      </div>
    </div>
  </header>
);

export default Header;
