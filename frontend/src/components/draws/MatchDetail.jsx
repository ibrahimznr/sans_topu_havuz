import { fmt } from "@/lib/api";
import { Label } from "@/components/Panel";
import { ComboBalls } from "@/components/Ball";

const MatchDetail = ({ game, detail, drawId }) => {
  const near = detail[game.nearKey] || [];
  return (
    <div data-testid={`draw-detail-${drawId}`} className="border-t border-slate-800 p-4 space-y-5 pop">
      {detail.tiers.length > 0 && (
        <div>
          <Label>Eşleşme Kademeleri (havuz: {fmt(detail.pool_size)})</Label>
          <div className={`grid grid-cols-2 ${detail.tiers.length > 3 ? "sm:grid-cols-4" : "sm:grid-cols-3"} gap-3 mt-3`}>
            {detail.tiers.map((t) => (
              <div key={t.hits} data-testid={`tier-${drawId}-${t.hits}`} className="rounded-lg border border-slate-800 bg-slate-900/60 p-3">
                <p className="text-xs text-slate-400">{t.hits} {game.bonusMax ? "ana sayı" : "sayı"} tutan</p>
                <p className="font-mono text-lg text-slate-100 tabular-nums">{fmt(t.count)}</p>
                {t.with_bonus != null && <p className="text-[11px] text-rose-300/80 font-mono">+ artı top: {fmt(t.with_bonus)}</p>}
              </div>
            ))}
          </div>
          {!game.bonusMax && <p className="text-[11px] text-slate-500 mt-2">Havuz her altılıyı bir kez içerdiği için bu sayılar her çekilişte aynıdır: C(6,k) × C(54,6−k).</p>}
        </div>
      )}
      {detail.exact_id && detail.in_id_batches && (
        <div data-testid={`draw-batches-${drawId}`}>
          <Label>ID #{fmt(detail.exact_id)} kayıtlı ID listelerinde</Label>
          <p className="text-sm text-slate-300 mt-2">
            {detail.in_id_batches.length
              ? detail.in_id_batches.map((b) => `${fmt(b.count)} ID'lik liste (${new Date(b.created_at).toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short" })})`).join(" · ")
              : "Hiçbir kayıtlı ID listesinde bulunmuyor."}
          </p>
        </div>
      )}
      {near.length > 0 && (
        <div>
          <Label>{game.nearLabel} ({fmt(near.length)})</Label>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(16.5rem,1fr))] gap-2 mt-3 max-h-80 overflow-y-auto pr-1" data-testid={`near-matches-${drawId}`}>
            {near.map((r) => (
              <div key={r.id} className={`flex items-center gap-3 rounded-lg border px-3 py-2 ${r.bonus_match ? "border-rose-500/40 bg-rose-500/5" : "border-slate-800"}`}>
                <span className="font-mono text-xs text-amber-300 w-20 shrink-0">#{fmt(r.id)}</span>
                <div className="min-w-max"><ComboBalls main={r.main_numbers} bonus={r.bonus_number} size={game.bonusMax ? "sm" : "xs"} /></div>
              </div>
            ))}
          </div>
        </div>
      )}
      {!detail.pool_size && <p className="text-sm text-slate-500">{game.label} havuzu boş; eşleşmeleri görmek için önce havuzu üretin.</p>}
    </div>
  );
};

export default MatchDetail;
