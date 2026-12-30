import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Loader2, RefreshCw, Trophy } from "lucide-react";
import { Ball } from "@/components/Ball";
import { useCoupon, columnKey } from "@/context/CouponContext";
import { gameOf, evaluateColumn, bestKey } from "@/lib/games";
import ExportButtons from "@/components/coupon/ExportButtons";

export const fmtDay = (d) => (d ? d.split("-").reverse().join(".") : "Tarihsiz");

// İsabet eden sayı dolu top, isabet etmeyen içi boş halka
export const Num = ({ n, hit, bonus }) => (hit ? <Ball n={n} bonus={bonus} size="xs" /> : (
  <span className={`w-6 h-6 rounded-full inline-flex items-center justify-center font-mono font-bold text-[10px] tabular-nums shrink-0 border ${bonus ? "border-rose-500/70 text-rose-200/80" : "border-slate-600 text-slate-400"}`}>{n}</span>
));

// Kolon satırları ve çekiliş kartı: kupon kutusu ve paylaşılan kupon sayfası ortak kullanır
export const DrawCard = ({ game, draw, latest = true, onRefresh }) => (
  <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-center">
    <div className="flex items-center justify-between">
      <span className="w-6" />
      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-400">{latest ? "Son " : ""}{game.label} Çekilişi</p>
      {onRefresh ? <button onClick={onRefresh} className="p-1 rounded text-slate-500 hover:text-slate-200" aria-label="Yenile" title="Yenile"><RefreshCw className="h-3.5 w-3.5" /></button> : <span className="w-6" />}
    </div>
    <p className="text-xs text-slate-400 mt-0.5" data-testid="coupon-result-date">{fmtDay(draw.draw_date)}</p>
    <div className="flex items-center justify-center gap-1.5 mt-2.5 flex-wrap" data-testid="coupon-result-draw">
      {draw.main_numbers.map((n) => <Ball key={n} n={n} size="sm" />)}
      {game.bonusMax && <><span className="text-slate-500 font-mono">+</span><Ball n={draw.bonus_number} bonus size="sm" /></>}
    </div>
  </div>
);

export const ResultSummary = ({ game, results }) => {
  const winners = results.filter((x) => x.r.winning);
  const best = bestKey(game, winners.map((x) => x.r.key));
  return (
    <div data-testid="coupon-result-summary" className={`flex items-center gap-2 rounded-lg px-3 py-2 text-xs ${winners.length ? "bg-emerald-500/10 border border-emerald-500/30 text-emerald-200" : "bg-slate-800/50 border border-slate-700 text-slate-300"}`}>
      <Trophy className="h-4 w-4 shrink-0" />
      {winners.length
        ? <span><b>{winners.length}</b> kolon ikramiye kategorisinde · en iyi <b className="font-mono">{best}{game.bonusMax ? "" : " bilen"}</b></span>
        : <span>Bu kuponda ikramiye kategorisine giren kolon yok.</span>}
    </div>
  );
};

export const ResultRow = ({ c, r, i, draw, testPrefix = "coupon-result" }) => (
  <div data-testid={`${testPrefix}-row-${i}`} className={`flex items-center gap-2 rounded-lg px-2 py-1.5 ${r.winning ? "bg-emerald-500/[0.07]" : ""}`}>
    <span className="font-mono text-[11px] text-slate-500 w-5 text-right shrink-0">{i + 1}</span>
    <div className="flex items-center gap-1 flex-1 min-w-0">
      {c.main_numbers.map((n) => <Num key={n} n={n} hit={draw.main_numbers.includes(n)} />)}
      {c.bonus_number != null && <><span className="w-1.5" /><Num n={c.bonus_number} hit={r.bonusHit} bonus /></>}
    </div>
    <span data-testid={`${testPrefix}-key-${i}`} title={r.winning ? "İkramiye kategorisi" : "İkramiye kategorisi değil"}
      className={`font-mono text-[11px] font-bold px-1.5 py-0.5 rounded shrink-0 ${r.winning ? "bg-emerald-500 text-ink" : "text-slate-500"}`}>
      {r.key}
    </span>
  </div>
);

// Oyunun kayıtlı çekilişleri (yeniden eskiye). draws → undefined: yükleniyor
export const useDraws = (game) => {
  const [state, setState] = useState({ draws: undefined, error: false });
  const load = useCallback(async () => {
    setState({ draws: undefined, error: false });
    try {
      const { data } = await game.drawApi.get("/brief");
      setState({ draws: data, error: false });
    } catch {
      setState({ draws: [], error: true });
    }
  }, [game]);
  useEffect(() => { load(); }, [load]);
  return { ...state, load };
};

const Bubble = ({ children, testId }) => <div data-testid={testId} className="coupon-bubble coupon-bubble-in text-sm text-slate-300 leading-relaxed">{children}</div>;

// Kolonların tek bir çekilişe göre sonucu. coupon: kayıtlı kupon (yoksa açık kupon dışa aktarılır)
const Results = ({ game, draw, latest, columns, name, coupon, onRefresh, onNeedAuth }) => {
  const results = columns.map((c) => ({ c, r: evaluateColumn(game, c, draw) }));
  return (
    <>
      <DrawCard game={game} draw={draw} latest={latest} onRefresh={onRefresh} />
      {!results.length ? (
        <Bubble>{game.label} kuponunuz boş. Sonucu görmek için kupona kolon ekleyin ya da Taslaklarım'dan bir kupon açın.</Bubble>
      ) : (
        <>
          <ResultSummary game={game} results={results} />
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400 mb-2 px-1">Numaraların {name ? `· ${name}` : ""}</p>
            <div className="space-y-1">
              {results.map(({ c, r }, i) => <ResultRow key={columnKey(c)} c={c} r={r} i={i} draw={draw} />)}
            </div>
          </div>
          <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-[11px] text-slate-500">
            <span>Sonucu dışa aktar</span>
            <ExportButtons coupon={coupon} resultDrawId={draw.id} onNeedAuth={onNeedAuth} testId="coupon-result-export" />
          </div>
          <p className="text-[10px] text-slate-500 leading-relaxed px-1">Dolu toplar {fmtDay(draw.draw_date)} çekilişinde çıkan sayılardır. Sağdaki değer {game.bonusMax ? "ana sayı + artı top isabetidir" : "tutan sayı adedidir"}; yeşil olanlar ikramiye kategorisidir ({game.winningText}). Kesin sonuç için biletinizi resmi kanaldan sorgulayın.</p>
        </>
      )}
    </>
  );
};

const NoDraw = ({ date, game }) => <Bubble testId="coupon-result-missing">{fmtDay(date)} için kayıtlı {game.label} çekilişi yok. <b className="text-slate-100">Çekilişler</b> sayfasında girildiğinde sonuç burada görünür.</Bubble>;
const Loading = () => <div className="flex-1 flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-amber-400" /></div>;

// Oynanmış kupon: her zaman kendi çekiliş tarihine göre
export const PlayedResult = ({ coupon, onClose }) => {
  const game = gameOf(coupon.game);
  const { draws, error, load } = useDraws(game);
  const draw = draws?.find((d) => d.draw_date === coupon.play.date);
  return (
    <div className="flex-1 min-h-0 flex flex-col" data-testid="played-result">
      <div className="flex items-center gap-2 px-3 py-2 border-b border-slate-800">
        <button type="button" data-testid="played-result-back" onClick={onClose} className="p-1.5 text-slate-400 hover:text-slate-100" aria-label="Taslaklara dön"><ArrowLeft className="h-4 w-4" /></button>
        <p className="text-sm font-semibold text-slate-100 truncate">{coupon.name}</p>
      </div>
      {draws === undefined ? <Loading /> : (
        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          {error ? <Bubble>Çekilişler alınamadı.</Bubble> : draw
            ? <Results game={game} draw={draw} latest={draw === draws[0]} columns={coupon.columns} name={coupon.name} coupon={coupon} onRefresh={load} />
            : <NoDraw date={coupon.play.date} game={game} />}
        </div>
      )}
    </div>
  );
};

const ResultTab = ({ onNeedAuth }) => {
  const { draft, game: gameId, setDrawDate } = useCoupon();
  const game = gameOf(gameId);
  const { draws, error, load } = useDraws(game);

  if (draws === undefined) return <Loading />;
  if (!draws.length) {
    return (
      <div className="flex-1 p-4">
        <Bubble testId="coupon-result-empty">
          {error ? "Çekilişler alınamadı." : <>Henüz {game.label} çekilişi girilmedi. <b className="text-slate-100">Çekilişler</b> sekmesinde {game.label}'yu seçip çekiliş sonucunu girin.</>}
        </Bubble>
      </div>
    );
  }

  const chosen = draft.drawDate;
  const draw = chosen ? draws.find((d) => d.draw_date === chosen) : draws[0];
  const dates = [...new Set([chosen, ...draws.map((d) => d.draw_date)].filter(Boolean))].sort().reverse();

  return (
    <div className="flex-1 overflow-y-auto p-3 space-y-3" data-testid="coupon-result">
      <label className="flex items-center justify-between gap-3 px-1 text-xs font-semibold text-slate-400">
        <span>Kuponun çekiliş tarihi</span>
        <select data-testid="coupon-result-select" value={chosen || ""} onChange={(e) => setDrawDate(e.target.value || null)} className="field !py-1.5 !pl-3 text-sm">
          <option value="">Son çekiliş</option>
          {dates.map((d) => <option key={d} value={d}>{fmtDay(d)}</option>)}
        </select>
      </label>
      {draw
        ? <Results game={game} draw={draw} latest={draw === draws[0]} columns={draft.columns} name={draft.name} onRefresh={load} onNeedAuth={onNeedAuth} />
        : <NoDraw date={chosen} game={game} />}
    </div>
  );
};

export default ResultTab;
