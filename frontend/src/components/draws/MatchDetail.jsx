import { fmt } from "@/lib/api";
import { Label } from "@/components/Panel";
import { ComboBalls } from "@/components/Ball";

const MatchDetail = ({ detail, drawId }) => (
  <div data-testid={`draw-detail-${drawId}`} className="border-t border-slate-800 p-4 space-y-5 pop">
    <div>
      <Label>Eşleşme Kademeleri (havuz: {fmt(detail.pool_size)})</Label>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-3">
        {detail.tiers.map((t) => (
          <div key={t.hits} data-testid={`tier-${drawId}-${t.hits}`} className="rounded-lg border border-slate-800 bg-slate-900/60 p-3">
            <p className="text-xs text-slate-400">{t.hits} ana sayı tutan</p>
            <p className="font-mono text-lg text-slate-100 tabular-nums">{fmt(t.count)}</p>
            <p className="text-[11px] text-rose-300/80 font-mono">+ artı top: {fmt(t.with_bonus)}</p>
          </div>
        ))}
      </div>
    </div>
    {detail.exact_id && (
      <div data-testid={`draw-batches-${drawId}`}>
        <Label>ID #{fmt(detail.exact_id)} kayıtlı ID listelerinde</Label>
        <p className="text-sm text-slate-300 mt-2">
          {detail.in_id_batches.length
            ? detail.in_id_batches.map((b) => `${fmt(b.count)} ID'lik liste (${new Date(b.created_at).toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short" })})`).join(" · ")
            : "Hiçbir kayıtlı ID listesinde bulunmuyor."}
        </p>
      </div>
    )}
    {detail.four_matches.length > 0 && (
      <div>
        <Label>4 ana sayı tutan ID'ler ({fmt(detail.four_matches.length)})</Label>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2 mt-3 max-h-80 overflow-y-auto pr-1" data-testid={`four-matches-${drawId}`}>
          {detail.four_matches.map((r) => (
            <div key={r.id} className={`flex items-center gap-3 rounded-lg border px-3 py-2 ${r.bonus_match ? "border-rose-500/40 bg-rose-500/5" : "border-slate-800"}`}>
              <span className="font-mono text-xs text-amber-300 w-16 shrink-0">#{fmt(r.id)}</span>
              <ComboBalls main={r.main_numbers} bonus={r.bonus_number} size="sm" />
            </div>
          ))}
        </div>
      </div>
    )}
  </div>
);

export default MatchDetail;
