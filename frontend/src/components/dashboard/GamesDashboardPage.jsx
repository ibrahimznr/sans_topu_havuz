import { ArrowRight } from "lucide-react";
import { Label } from "@/components/Panel";
import { TABS } from "@/components/Sidebar";
import { GameCard } from "@/components/dashboard/DashboardPage";
import { GAMES, GAME_IDS } from "@/lib/games";

// Şans Oyunları alt dashboard'ı: menüde ayrı satırı olmayan araçlar (TABS'ta parent: "gamesdash") buradan açılır
const GamesDashboardPage = ({ onTab }) => (
  <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-28 space-y-8" data-testid="games-dashboard-page">
    <h1 className="sr-only">Şans Oyunları Dashboard</h1>
    <section>
      <Label>Araçlar</Label>
      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4 mt-3">
        {TABS.filter((t) => t.parent === "gamesdash").map((t) => (
          <button key={t.id} type="button" data-testid={`gamesdash-tool-${t.id}`} onClick={() => onTab(t.id)}
            className="panel group p-5 flex items-center gap-4 text-left transition-colors hover:!border-amber-500">
            <span className="p-2.5 rounded-lg bg-slate-800/80 border border-slate-700/60 shrink-0"><t.icon className="h-5 w-5 text-amber-400" /></span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-slate-100">{t.label}</span>
              <span className="block text-xs text-slate-400 mt-0.5">{t.desc}</span>
            </span>
            <ArrowRight className="h-4 w-4 shrink-0 text-slate-500 group-hover:text-amber-400" />
          </button>
        ))}
      </div>
    </section>
    <section>
      <Label>Oyunlar</Label>
      <div className="grid lg:grid-cols-2 gap-6 items-start mt-3">
        {GAME_IDS.map((id) => <GameCard key={id} game={GAMES[id]} onTab={onTab} />)}
      </div>
    </section>
  </main>
);

export default GamesDashboardPage;
