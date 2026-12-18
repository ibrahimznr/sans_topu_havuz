import { useCallback, useEffect, useState } from "react";
import { Loader2, RefreshCw, Trophy } from "lucide-react";
import { drawApi } from "@/lib/api";
import { Ball } from "@/components/Ball";
import { useCoupon, columnKey } from "@/context/CouponContext";
import ExportButtons from "@/components/coupon/ExportButtons";

// Şans Topu ikramiye kategorileri (ana sayı isabeti + artı top isabeti)
export const WINNING = ["5+1", "5+0", "4+1", "4+0", "3+1", "3+0", "2+1", "1+1"];
export const RANK = Object.fromEntries(WINNING.map((k, i) => [k, i]));

export const fmtDay = (d) => (d ? d.split("-").reverse().join(".") : "Tarihsiz");

export const evaluate = (col, draw) => {
  const drawn = new Set(draw.main_numbers);
  const hits = col.main_numbers.filter((n) => drawn.has(n)).length;
  const bonusHit = col.bonus_number === draw.bonus_number;
  const key = `${hits}+${bonusHit ? 1 : 0}`;
  return { hits, bonusHit, key, winning: key in RANK };
};

// İsabet eden sayı dolu top, isabet etmeyen içi boş halka
export const Num = ({ n, hit, bonus }) => (hit ? <Ball n={n} bonus={bonus} size="xs" /> : (
  <span className={`w-6 h-6 rounded-full inline-flex items-center justify-center font-mono font-bold text-[10px] tabular-nums shrink-0 border ${bonus ? "border-rose-500/70 text-rose-200/80" : "border-slate-600 text-slate-400"}`}>{n}</span>
));

const ResultTab = ({ onNeedAuth }) => {
  const { draft } = useCoupon();
  const [draw, setDraw] = useState(undefined); // undefined: yükleniyor, null: çekiliş yok
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    setError(false);
    setDraw(undefined);
    try {
      const { data } = await drawApi.get("/latest");
      setDraw(data);
    } catch {
      setError(true);
      setDraw(null);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  if (draw === undefined) return <div className="flex-1 flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-amber-400" /></div>;
  if (!draw) {
    return (
      <div className="flex-1 p-4">
        <div className="coupon-bubble coupon-bubble-in text-sm text-slate-300 leading-relaxed" data-testid="coupon-result-empty">
          {error ? "Son çekiliş alınamadı." : <>Henüz çekiliş girilmedi. <b className="text-slate-100">Çekilişler</b> sekmesinden çekiliş sonucunu girin.</>}
        </div>
      </div>
    );
  }

  const results = draft.columns.map((c) => ({ c, r: evaluate(c, draw) }));
  const winners = results.filter((x) => x.r.winning);
  const best = winners.map((x) => x.r.key).sort((a, b) => RANK[a] - RANK[b])[0];

  return (
    <div className="flex-1 overflow-y-auto p-3 space-y-3" data-testid="coupon-result">
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-center">
        <div className="flex items-center justify-between">
          <span className="w-6" />
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-400">Son Çekiliş</p>
          <button onClick={load} className="p-1 rounded text-slate-500 hover:text-slate-200" aria-label="Yenile" title="Yenile"><RefreshCw className="h-3.5 w-3.5" /></button>
        </div>
        <p className="text-xs text-slate-400 mt-0.5" data-testid="coupon-result-date">{fmtDay(draw.draw_date)}</p>
        <div className="flex items-center justify-center gap-1.5 mt-2.5" data-testid="coupon-result-draw">
          {draw.main_numbers.map((n) => <Ball key={n} n={n} size="sm" />)}
          <span className="text-slate-500 font-mono">+</span>
          <Ball n={draw.bonus_number} bonus size="sm" />
        </div>
      </div>

      {!results.length ? (
        <div className="coupon-bubble coupon-bubble-in text-sm text-slate-300">Kuponunuz boş. Sonucu görmek için kupona kolon ekleyin ya da Taslaklarım'dan bir kupon açın.</div>
      ) : (
        <>
          <div data-testid="coupon-result-summary" className={`flex items-center gap-2 rounded-lg px-3 py-2 text-xs ${winners.length ? "bg-emerald-500/10 border border-emerald-500/30 text-emerald-200" : "bg-slate-800/50 border border-slate-700 text-slate-300"}`}>
            <Trophy className="h-4 w-4 shrink-0" />
            {winners.length
              ? <span><b>{winners.length}</b> kolon ikramiye kategorisinde · en iyi <b className="font-mono">{best}</b></span>
              : <span>Bu kuponda ikramiye kategorisine giren kolon yok.</span>}
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400 mb-2 px-1">Numaraların {draft.name ? `· ${draft.name}` : ""}</p>
            <div className="space-y-1">
              {results.map(({ c, r }, i) => (
                <div key={columnKey(c)} data-testid={`coupon-result-row-${i}`} className={`flex items-center gap-2 rounded-lg px-2 py-1.5 ${r.winning ? "bg-emerald-500/[0.07]" : ""}`}>
                  <span className="font-mono text-[11px] text-slate-500 w-5 text-right shrink-0">{i + 1}</span>
                  <div className="flex items-center gap-1 flex-1 min-w-0">
                    {c.main_numbers.map((n) => <Num key={n} n={n} hit={draw.main_numbers.includes(n)} />)}
                    <span className="w-1.5" />
                    <Num n={c.bonus_number} hit={r.bonusHit} bonus />
                  </div>
                  <span data-testid={`coupon-result-key-${i}`} title={r.winning ? "İkramiye kategorisi" : "İkramiye kategorisi değil"}
                    className={`font-mono text-[11px] font-bold px-1.5 py-0.5 rounded shrink-0 ${r.winning ? "bg-emerald-500 text-slate-950" : "text-slate-500"}`}>
                    {r.key}
                  </span>
                </div>
              ))}
            </div>
          </div>
          <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-[11px] text-slate-500">
            <span>Sonucu dışa aktar</span>
            <ExportButtons resultDrawId={draw.id} onNeedAuth={onNeedAuth} testId="coupon-result-export" />
          </div>
          <p className="text-[10px] text-slate-500 leading-relaxed px-1">Dolu toplar son çekilişte çıkan sayılardır. Sağdaki değer ana sayı + artı top isabetidir; yeşil olanlar ikramiye kategorisidir (5+1, 5, 4+1, 4, 3+1, 3, 2+1, 1+1).</p>
        </>
      )}
    </div>
  );
};

export default ResultTab;
