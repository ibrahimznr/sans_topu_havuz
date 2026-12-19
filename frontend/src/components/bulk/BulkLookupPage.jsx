import { useEffect, useState } from "react";
import { toast } from "sonner";
import { fmt } from "@/lib/api";
import { gameOf } from "@/lib/games";
import GameSwitch from "@/components/GameSwitch";
import IdQueryInput from "@/components/bulk/IdQueryInput";
import BulkResults from "@/components/bulk/BulkResults";
import { mergeIds } from "@/components/bulk/ids";

const GAME_KEY = "bulk-game";
// Her oyunun ID listesi ayrı saklanır (Şans Topu için eski anahtar korunur)
const STORE = { sanstopu: "bulk-lookup-ids", superloto: "bulk-lookup-ids-superloto" };
const readIds = (game) => {
  try {
    const v = JSON.parse(localStorage.getItem(STORE[game]) || "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
};

// Süper Loto havuzunun boyutu; havuz yüklenirken / üretilirken birkaç saniyede bir yeniden sorulur
const usePoolSize = (game, sansTotal) => {
  const [sl, setSl] = useState({ total: null, waiting: false });
  useEffect(() => {
    if (game.id !== "superloto") return undefined;
    let live = true;
    let timer;
    const poll = async () => {
      try {
        const { data } = await game.poolApi.get("/stats");
        const waiting = data.loading || !!data.busy;
        if (live) setSl({ total: data.total_combinations, waiting });
        if (live && waiting) timer = setTimeout(poll, 3000);
      } catch {
        if (live) setSl({ total: 0, waiting: false });
      }
    };
    poll();
    return () => { live = false; clearTimeout(timer); };
  }, [game]);
  return game.id === "superloto" ? sl : { total: sansTotal, waiting: false };
};

const BulkLookupPage = ({ total }) => {
  const [gameId, setGameId] = useState(() => gameOf(localStorage.getItem(GAME_KEY)).id);
  const game = gameOf(gameId);
  const [lists, setLists] = useState(() => ({ sanstopu: readIds("sanstopu"), superloto: readIds("superloto") }));
  const ids = lists[game.id];
  const [res, setRes] = useState({ game: null, data: null }); // sonuç hangi oyuna ait olduğuyla tutulur
  const result = res.game === game.id ? res.data : null;
  const [loading, setLoading] = useState(false);
  const pool = usePoolSize(game, total);
  const ready = !!pool.total && !pool.waiting;

  const setIds = (next) => setLists((all) => ({ ...all, [game.id]: next }));
  const choose = (id) => { localStorage.setItem(GAME_KEY, id); setGameId(id); };

  useEffect(() => {
    localStorage.setItem(STORE[game.id], JSON.stringify(ids));
    if (!ids.length || !ready) {
      setRes({ game: game.id, data: null });
      setLoading(false);
      return undefined;
    }
    let live = true;
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const { data } = await game.poolApi.post("/bulk-lookup", { ids });
        if (live) setRes({ game: game.id, data });
      } catch (e) {
        if (live) toast.error(e.response?.data?.detail || "Sorgu hatası");
      } finally {
        if (live) setLoading(false);
      }
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [ids, ready, game]);

  const add = (incoming) => {
    const next = mergeIds(ids, incoming);
    const added = next.length - ids.length;
    if (!added) toast.info("Bu ID'ler zaten listede");
    else if (incoming.length > 1) toast.success(`${added} ID eklendi`);
    setIds(next);
  };

  return (
    <main data-testid="bulk-lookup-page" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-20 space-y-6">
      <section className="pt-10 pb-2 rise">
        <p className="text-xs font-semibold uppercase tracking-[0.25em] text-amber-400/90 mb-3">Ard arda ID sorgusu</p>
        <h1 className="font-display font-black tracking-tight text-4xl sm:text-5xl text-slate-50 leading-[1.05]">
          Toplu <span className="text-amber-400">ID Sorgu</span>
        </h1>
        <p className="mt-4 max-w-2xl text-slate-400 leading-relaxed">
          Oyunu seçin, ID'leri tek tek ya da toplu girin; sistem o oyunun havuzundaki eşleşen kolonları sırayla listeler,
          Excel veya metin olarak çıktı verir. Her oyunun sorgu listesi ayrı tutulur.
        </p>
        <div className="mt-6">
          <GameSwitch testPrefix="bulk" value={game.id} onChange={choose}
            sub={(g) => `${fmt(lists[g.id].length)} ID · havuz 1–${fmt(g.total)}`} />
        </div>
      </section>
      <div key={game.id} className="space-y-6" data-testid={`bulk-${game.id}`}>
        <IdQueryInput game={game} poolTotal={pool.total} waiting={pool.waiting} onAdd={add} disabled={!ready} />
        <BulkResults game={game} ids={ids} result={result} loading={loading}
          onRemove={(id) => setIds(ids.filter((i) => i !== id))} onClear={() => setIds([])} />
      </div>
    </main>
  );
};

export default BulkLookupPage;
