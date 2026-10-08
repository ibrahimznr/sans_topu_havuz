import { CheckCircle2 } from "lucide-react";
import { fmt, fmtMean } from "@/lib/api";
import { Label } from "@/components/Panel";

const ROWS = [
  { k: "arithmetic", l: "Gerçekleşen Aritmetik Ortalama" },
  { k: "geometric", l: "Gerçekleşen Geometrik Ortalama" },
  { k: "harmonic", l: "Gerçekleşen Harmonik Ortalama" },
];

const MeanSummary = ({ result }) => {
  const { stats, params, target_error } = result;
  return (
    <div data-testid="mean-summary-card" className="mt-6 rounded-xl border border-slate-800 bg-slate-950/50 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <Label>Özet / Doğrulama</Label>
        <span data-testid="summary-uniqueness" className="inline-flex items-center gap-1.5 text-xs text-emerald-300">
          <CheckCircle2 className="h-3.5 w-3.5" /> {stats.unique ? "Tüm değerler benzersiz" : "Tekrar eden değer var"} · {fmt(stats.min)} – {fmt(stats.max)}
        </span>
      </div>
      <div className="grid sm:grid-cols-3 gap-3">
        {ROWS.map(({ k, l }) => {
          const targeted = params.mean_type === k;
          return (
            <div key={k} data-testid={`summary-${k}`} className={`rounded-lg border p-4 ${targeted ? "border-amber-500/50 bg-amber-500/5" : "border-slate-800 bg-slate-900/60"}`}>
              <p className="text-xs text-slate-400">{l}</p>
              <p data-testid={`summary-${k}-value`} className={`font-mono text-lg mt-1 tabular-nums break-all ${targeted ? "text-amber-300" : "text-slate-100"}`}>{fmtMean(stats[k])}</p>
              {targeted && (
                <p data-testid="summary-target-deviation" className="text-[11px] text-slate-400 mt-2 font-mono">
                  Hedef {fmtMean(params.target_mean)} · sapma {Number(target_error).toExponential(2)}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default MeanSummary;
