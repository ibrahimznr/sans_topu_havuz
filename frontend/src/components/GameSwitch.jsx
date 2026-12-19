import { GAMES, GAME_IDS } from "@/lib/games";

// Oyun seçici: iki büyük sekme; her oyunun altında kısa bilgi (sub) yazar
const GameSwitch = ({ value, onChange, sub, testPrefix }) => (
  <div role="tablist" aria-label="Oyun" data-testid={`${testPrefix}-game-switch`} className="grid grid-cols-2 gap-2 p-1.5 rounded-2xl bg-slate-900/70 border border-slate-800 max-w-xl">
    {GAME_IDS.map((id) => {
      const g = GAMES[id];
      const on = value === id;
      return (
        <button key={id} role="tab" aria-selected={on} data-testid={`${testPrefix}-game-${id}`} onClick={() => onChange(id)}
          className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${on ? "bg-amber-500/15 border border-amber-500/40 text-amber-200" : "border border-transparent text-slate-400 hover:text-slate-200 hover:bg-slate-800/50"}`}>
          <g.icon className={`h-5 w-5 shrink-0 ${on ? "text-amber-400" : ""}`} />
          <span className="min-w-0">
            <span className="block text-sm font-semibold truncate">{g.label}</span>
            <span className="block text-[11px] opacity-70 truncate">{sub(g)}</span>
          </span>
        </button>
      );
    })}
  </div>
);

export default GameSwitch;
