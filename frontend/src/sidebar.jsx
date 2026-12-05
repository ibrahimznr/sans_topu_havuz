import { Dice5, Hash, BarChart3, ScanSearch, PanelLeftClose, FlaskConical, PanelLeftOpen, X } from "lucide-react";
import { fmt } from "@/lib/api";

export const TABS = [
  { id: "sans", label: "Şans Topu", desc: "Kombinasyon havuzu", icon: Dice5 },
  { id: "ids", label: "Otomatik ID Üreteci", desc: "Hedef ortalamalı ID", icon: Hash },
  { id: "draws", label: "Çekilişler", desc: "Eşleşme & istatistik", icon: BarChart3 },
  { id: "bulk", label: "Toplu ID Sorgu", desc: "Ard arda ID eşleştirme", icon: ScanSearch },
  { id: "test", label: "Geriye Dönük Test", desc: "Yöntemi geçmişte dene", icon: FlaskConical },
];

const NavItem = ({ t, active, collapsed, onClick }) => (
  <button
    data-testid={`tab-${t.id}`}
    onClick={onClick}
    title={collapsed ? t.label : undefined}
    aria-current={active ? "page" : undefined}
    className={`side-item ${active ? "is-on" : ""} ${collapsed ? "justify-center" : ""}`}
  >
    <t.icon className="h-5 w-5 shrink-0" />
    {!collapsed && (
      <span className="min-w-0 text-left">
        <span className="block text-sm font-semibold truncate">{t.label}</span>
        <span className="block text-[11px] opacity-70 truncate">{t.desc}</span>
      </span>
    )}
  </button>
);

const Sidebar = ({ tab, onTab, collapsed, onToggle, mobileOpen, onClose, total }) => (
  <>
    <div onClick={onClose} className={`md:hidden fixed inset-0 z-40 bg-black/60 backdrop-blur-sm transition-opacity ${mobileOpen ? "opacity-100" : "opacity-0 pointer-events-none"}`} data-testid="sidebar-overlay" />
    <aside
      data-testid="sidebar"
      data-collapsed={collapsed}
      className={`side fixed md:sticky top-0 left-0 z-50 h-screen shrink-0 flex flex-col border-r border-slate-800/80 glass
        ${collapsed ? "md:w-[76px]" : "md:w-64"} w-72 ${mobileOpen ? "translate-x-0" : "-translate-x-full"} md:translate-x-0`}
    >
      <div className={`h-16 flex items-center gap-3 px-4 border-b border-slate-800/80 ${collapsed ? "md:justify-center" : ""}`}>
        <div className="p-2 rounded-lg bg-amber-500 text-slate-950 shrink-0"><Dice5 className="h-5 w-5" /></div>
        <div className={`min-w-0 flex-1 ${collapsed ? "md:hidden" : ""}`}>
          <p data-testid="app-title" className="font-display font-black tracking-tight text-slate-50 truncate">Şans Topu</p>
          <p className="text-[11px] text-slate-400 font-mono truncate">{fmt(total)} kolon</p>
        </div>
        <button data-testid="sidebar-close-mobile" onClick={onClose} className="md:hidden p-2 rounded-md text-slate-400 hover:text-slate-100" aria-label="Menüyü kapat"><X className="h-5 w-5" /></button>
      </div>
      <nav className="flex-1 p-3 space-y-1.5 overflow-y-auto" data-testid="tab-nav">
        {TABS.map((t) => (
          <NavItem key={t.id} t={t} active={tab === t.id} collapsed={collapsed && !mobileOpen} onClick={() => { onTab(t.id); onClose(); }} />
        ))}
      </nav>
      <div className="hidden md:block p-3 border-t border-slate-800/80">
        <button data-testid="sidebar-toggle" onClick={onToggle} className={`side-item w-full ${collapsed ? "justify-center" : ""}`} aria-label={collapsed ? "Menüyü genişlet" : "Menüyü daralt"}>
          {collapsed ? <PanelLeftOpen className="h-5 w-5" /> : <><PanelLeftClose className="h-5 w-5" /><span className="text-sm font-medium">Menüyü daralt</span></>}
        </button>
      </div>
    </aside>
  </>
);

export default Sidebar;
