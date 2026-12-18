import { useEffect, useState, useCallback } from "react";
import { toast } from "sonner";
import { Label } from "@/components/Panel";
import { GAMES, GAME_IDS, gameOf } from "@/lib/games";
import DrawEntry from "@/components/draws/DrawEntry";
import StatsDashboard from "@/components/draws/StatsDashboard";
import DrawList from "@/components/draws/DrawList";

const GAME_KEY = "draws-game";

// Oyun seçici: iki büyük sekme; her oyunun kuralı altında yazar
const GameSwitch = ({ value, onChange, counts }) => (
  <div role="tablist" aria-label="Oyun" data-testid="draws-game-switch" className="grid grid-cols-2 gap-2 p-1.5 rounded-2xl bg-slate-900/70 border border-slate-800 max-w-xl">
    {GAME_IDS.map((id) => {
      const g = GAMES[id];
      const on = value === id;
      return (
        <button key={id} role="tab" aria-selected={on} data-testid={`draws-game-${id}`} onClick={() => onChange(id)}
          className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${on ? "bg-amber-500/15 border border-amber-500/40 text-amber-200" : "border border-transparent text-slate-400 hover:text-slate-200 hover:bg-slate-800/50"}`}>
          <g.icon className={`h-5 w-5 shrink-0 ${on ? "text-amber-400" : ""}`} />
          <span className="min-w-0">
            <span className="block text-sm font-semibold truncate">{g.label}</span>
            <span className="block text-[11px] opacity-70 truncate">{counts[id] != null ? `${counts[id]} çekiliş · ` : ""}{g.pick} sayı{g.bonusMax ? " + artı" : ""}</span>
          </span>
        </button>
      );
    })}
  </div>
);

const DrawsPage = () => {
  const [gameId, setGameId] = useState(() => gameOf(localStorage.getItem(GAME_KEY)).id);
  const game = gameOf(gameId);
  // Veri hangi oyuna ait olduğuyla tutulur: oyun değişince eski oyunun verisi yeni oyunla çizilmez
  const [data, setData] = useState({ game: null, draws: [], stats: null });
  const [counts, setCounts] = useState({});
  const ready = data.game === game.id;
  const draws = ready ? data.draws : [];
  const stats = ready ? data.stats : null;

  const choose = (id) => { localStorage.setItem(GAME_KEY, id); setGameId(id); };

  const load = useCallback(async () => {
    try {
      const [d, s] = await Promise.all([game.drawApi.get(""), game.drawApi.get("/stats/summary")]);
      setData({ game: game.id, draws: d.data, stats: s.data });
      setCounts((c) => ({ ...c, [game.id]: s.data.total_draws }));
    } catch {
      toast.error(`${game.label} çekilişleri yüklenemedi`);
    }
  }, [game]);

  useEffect(() => { load(); }, [load]);

  // Diğer oyunun çekiliş sayısı da seçicide görünsün
  useEffect(() => {
    GAME_IDS.filter((id) => id !== game.id).forEach((id) => {
      GAMES[id].drawApi.get("/stats/summary").then(({ data }) => setCounts((c) => ({ ...c, [id]: data.total_draws }))).catch(() => {});
    });
  }, [game.id]);

  const remove = async (id) => {
    if (!window.confirm("Bu çekilişi silmek istediğinize emin misiniz?")) return;
    try {
      await game.drawApi.delete(`/${id}`);
      toast.success("Çekiliş silindi");
      load();
    } catch {
      toast.error("Çekiliş silinemedi");
    }
  };

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-20 space-y-6" data-testid="draws-page">
      <section className="rise pt-10 sm:pt-14 pb-2">
        <Label>Gerçek Çekiliş Sonuçları</Label>
        <h1 className="font-display text-4xl sm:text-5xl font-black tracking-tight text-slate-50 mt-3 leading-[1.02]">
          Çekilişler & <span className="text-amber-400">İstatistik</span>
        </h1>
        <p className="text-slate-400 mt-4 max-w-2xl leading-relaxed">
          Oyunu seçin, çekilen kombinasyonları girin; üretilen havuzdaki ID karşılığını, kısmi eşleşmeleri ve en çok / en az çıkan sayıları görün.
        </p>
        <div className="mt-6"><GameSwitch value={game.id} onChange={choose} counts={counts} /></div>
      </section>
      <div key={game.id} className="space-y-6" data-testid={`draws-${game.id}`}>
        <DrawEntry game={game} onAdded={load} />
        {stats && <StatsDashboard game={game} stats={stats} />}
        <DrawList game={game} draws={draws} onDelete={remove} />
      </div>
    </main>
  );
};

export default DrawsPage;
