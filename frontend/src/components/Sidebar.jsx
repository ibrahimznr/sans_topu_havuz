import { useState } from "react";
import { Dice5, Layers, Hash, BarChart3, ScanSearch, PanelLeftClose, FlaskConical, PanelLeftOpen, X, Clover, ChevronDown, Sparkles, Gem, Grid3x3, Ticket, Coins, Trophy, Goal, ClipboardCheck, LayoutDashboard, LayoutGrid, Gamepad2, Blocks, Dices, Crown, NotebookPen } from "lucide-react";

export const TABS = [
  { id: "dashboard", label: "Dashboard", desc: "Genel bakış", icon: LayoutDashboard },
  { id: "harcama", label: "Harcama Günlüğüm", desc: "Harcama, kazanç ve net", icon: NotebookPen },
  { id: "iddaa", label: "Maçlar & Kupon", desc: "Oran ve tahminler", icon: Goal, group: "iddaa" },
  { id: "iddaaresults", label: "Maç Sonuçları", desc: "Skorlar & sonuç kuponu", icon: ClipboardCheck, group: "iddaa" },
  { id: "kazikazan", label: "Kazı Kazan", desc: "Hazırlanıyor", icon: Coins, soon: true },
  { id: "gamesdash", label: "Oyun Dashboard", desc: "Araçlar & son çekilişler", icon: LayoutGrid, group: "games" },
  { id: "sans", label: "Şans Topu", desc: "Kombinasyon havuzu", icon: Dice5, group: "games" },
  { id: "sayisal", label: "Çılgın Sayısal Loto", desc: "Hazırlanıyor", icon: Sparkles, group: "games", soon: true },
  { id: "superloto", label: "Süper Loto", desc: "Kombinasyon havuzu", icon: Gem, group: "games" },
  { id: "onnumara", label: "On Numara", desc: "Hazırlanıyor", icon: Grid3x3, group: "games", soon: true },
  { id: "millipiyango", label: "Milli Piyango", desc: "Hazırlanıyor", icon: Ticket, group: "games", soon: true },
  // parent: menüde ayrı satırı yoktur, üst sayfasından açılır; açıkken menüde üst sayfa işaretli kalır
  { id: "ids", label: "Otomatik ID Üreteci", desc: "Hedef ortalamalı ID", icon: Hash, parent: "gamesdash" },
  { id: "draws", label: "Çekilişler", desc: "Eşleşme & istatistik", icon: BarChart3, parent: "gamesdash" },
  { id: "bulk", label: "Toplu ID Sorgu", desc: "Ard arda ID eşleştirme", icon: ScanSearch, parent: "gamesdash" },
  { id: "test", label: "Geriye Dönük Test", desc: "Yöntemi geçmişte dene", icon: FlaskConical, parent: "gamesdash" },
  { id: "okey101", label: "101 Okey", desc: "Hazırlanıyor", icon: Blocks, group: "online", soon: true },
  { id: "tavla", label: "Tavla", desc: "Hazırlanıyor", icon: Dices, group: "online", soon: true },
  { id: "satranc", label: "Satranç", desc: "Hazırlanıyor", icon: Crown, group: "online", soon: true },
];

// Menü grupları: grubu olan sekmeler başlığın altında listelenir.
export const GROUPS = { games: { label: "Şans Oyunları", icon: Clover }, iddaa: { label: "İddaa", icon: Trophy }, online: { label: "Online Oyunlar", icon: Gamepad2 } };
const GROUP_STORE = "sidebar-groups-closed";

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

const NavGroup = ({ id, tabs, tab, collapsed, onSelect }) => {
  const g = GROUPS[id];
  const hasActive = tabs.some((t) => t.id === tab);
  const [closed, setClosed] = useState(() => JSON.parse(localStorage.getItem(GROUP_STORE) || "[]").includes(id));
  const open = !closed || hasActive; // aktif sekme gruptaysa grup hep açık
  const toggle = () => setClosed((c) => {
    const list = JSON.parse(localStorage.getItem(GROUP_STORE) || "[]").filter((x) => x !== id);
    if (!c) list.push(id);
    localStorage.setItem(GROUP_STORE, JSON.stringify(list));
    return !c;
  });

  if (collapsed) {
    // Daraltılmış menüde başlık yerine ince bir ayraç; sekmeler simge olarak kalır
    return (
      <div data-testid={`nav-group-${id}`} className="space-y-1.5 pb-1.5 border-b border-slate-800/80" title={g.label}>
        {tabs.map((t) => <NavItem key={t.id} t={t} active={tab === t.id} collapsed onClick={() => onSelect(t.id)} />)}
      </div>
    );
  }
  return (
    <div data-testid={`nav-group-${id}`}>
      <button data-testid={`nav-group-toggle-${id}`} onClick={toggle} aria-expanded={open}
        className="w-full flex items-center gap-2 px-3 pt-1 pb-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400 hover:text-slate-200">
        <g.icon className="h-4 w-4 text-amber-400 shrink-0" />
        <span className="flex-1 text-left truncate">{g.label}</span>
        <ChevronDown className={`h-4 w-4 transition-transform ${open ? "" : "-rotate-90"}`} />
      </button>
      {open && (
        <div className="ml-3 pl-2 border-l border-slate-800 space-y-1.5">
          {tabs.map((t) => <NavItem key={t.id} t={t} active={tab === t.id} onClick={() => onSelect(t.id)} />)}
        </div>
      )}
    </div>
  );
};

// TABS sırasını koruyarak gruplu sekmeleri ilk göründükleri yerde tek blokta toplar
const navBlocks = () => {
  const blocks = [];
  for (const t of TABS) {
    if (t.parent) continue;
    const last = blocks[blocks.length - 1];
    if (t.group && last?.group === t.group) last.tabs.push(t);
    else blocks.push(t.group ? { group: t.group, tabs: [t] } : { tab: t });
  }
  return blocks;
};

const Sidebar = ({ tab: current, onTab, collapsed, onToggle, mobileOpen, onClose }) => {
  const tab = TABS.find((t) => t.id === current)?.parent || current;
  return (
  <>
    <div onClick={onClose} className={`md:hidden fixed inset-0 z-40 bg-black/60 backdrop-blur-sm transition-opacity ${mobileOpen ? "opacity-100" : "opacity-0 pointer-events-none"}`} data-testid="sidebar-overlay" />
    <aside
      data-testid="sidebar"
      data-collapsed={collapsed}
      className={`side fixed md:sticky top-0 left-0 z-50 h-screen shrink-0 flex flex-col border-r border-slate-800/80 glass
        ${collapsed ? "md:w-[76px]" : "md:w-64"} w-72 ${mobileOpen ? "translate-x-0" : "-translate-x-full"} md:translate-x-0`}
    >
      <div className={`h-16 flex items-center gap-3 px-4 border-b border-slate-800/80 ${collapsed ? "md:justify-center" : ""}`}>
        <div className="p-2 rounded-lg bg-amber-500 text-ink shrink-0"><Layers className="h-5 w-5" /></div>
        <div className={`min-w-0 flex-1 ${collapsed ? "md:hidden" : ""}`}>
          <p data-testid="app-title" className="font-display font-black tracking-tight text-slate-50 truncate">Kolon Havuzu</p>
          <p className="text-[11px] text-slate-400 truncate">Şans oyunları analizi</p>
        </div>
        <button data-testid="sidebar-close-mobile" onClick={onClose} className="md:hidden p-2 rounded-md text-slate-400 hover:text-slate-100" aria-label="Menüyü kapat"><X className="h-5 w-5" /></button>
      </div>
      <nav className="flex-1 p-3 space-y-1.5 overflow-y-auto" data-testid="tab-nav">
        {navBlocks().map((b) => (b.group ? (
          <NavGroup key={b.group} id={b.group} tabs={b.tabs} tab={tab} collapsed={collapsed && !mobileOpen} onSelect={(id) => { onTab(id); onClose(); }} />
        ) : (
          <NavItem key={b.tab.id} t={b.tab} active={tab === b.tab.id} collapsed={collapsed && !mobileOpen} onClick={() => { onTab(b.tab.id); onClose(); }} />
        )))}
      </nav>
      <div className="hidden md:block p-3 border-t border-slate-800/80">
        <button data-testid="sidebar-toggle" onClick={onToggle} className={`side-item w-full ${collapsed ? "justify-center" : ""}`} aria-label={collapsed ? "Menüyü genişlet" : "Menüyü daralt"}>
          {collapsed ? <PanelLeftOpen className="h-5 w-5" /> : <><PanelLeftClose className="h-5 w-5" /><span className="text-sm font-medium">Menüyü daralt</span></>}
        </button>
      </div>
    </aside>
  </>
  );
};

export default Sidebar;
