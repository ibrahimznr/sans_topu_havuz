import { useState } from "react";
import { Flame } from "lucide-react";
import { Panel, Label } from "@/components/Panel";

// Sıcak sayı haritası: her sayı bir hücre; renk, sayının beklenen çıkma sayısından ne kadar saptığını gösterir.
// Beklenen = çekiliş sayısı × seçilen adet / sayı aralığı. Üstündekiler sıcak (turuncu→kırmızı), altındakiler soğuk (mavi).
const HOT = [239, 68, 68];
const WARM = [245, 158, 11];
const COLD = [59, 130, 246];

const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

const cellStyle = (count, expected, spread) => {
  const t = spread ? Math.max(-1, Math.min(1, (count - expected) / spread)) : 0;
  const strength = Math.abs(t);
  const rgb = t >= 0 ? mix(WARM, HOT, strength) : COLD;
  const alpha = 0.1 + strength * 0.8;
  return { style: { backgroundColor: `rgba(${rgb.join(",")}, ${alpha.toFixed(2)})`, borderColor: `rgba(${rgb.join(",")}, ${Math.min(1, alpha + 0.15).toFixed(2)})` }, strong: alpha > 0.55 };
};

const Grid = ({ rows, draws, pick, max, cols, bonus, testId, metric, compact }) => {
  const expected = (draws * pick) / max;
  const counts = rows.map((r) => r.count);
  const spread = Math.max(...counts.map((c) => Math.abs(c - expected)), 0.5);
  return (
    <div>
      <div data-testid={testId} className={`grid gap-1.5 sm:gap-2 ${cols}`}>
        {rows.map((r) => {
          const { style, strong } = cellStyle(r.count, expected, spread);
          const diff = r.count - expected;
          return (
            <div key={r.number} data-testid={`${testId}-${r.number}`} style={style}
              title={`${bonus ? "Artı top " : "Sayı "}${r.number}: ${r.count} kez (%${r.percent ?? (draws ? Math.round((r.count / draws) * 1000) / 10 : 0)}) · beklenen ${expected.toFixed(1)}${r.draws_since != null ? ` · ${r.draws_since === 0 ? "son çekilişte çıktı" : `${r.draws_since} çekiliştir çıkmadı`}` : ""}`}
              className={`aspect-square rounded-lg border flex flex-col items-center justify-center leading-none transition-transform hover:scale-105 hover:z-10 cursor-default ${strong ? "text-white" : "text-slate-100"}`}>
              <span className="font-mono font-bold text-sm sm:text-base">{r.number}</span>
              <span className={`font-mono text-[9px] sm:text-[10px] mt-1 ${strong ? "text-white/85" : "text-slate-400"}`}>
                {metric === "count" ? `${r.count}×` : `${diff >= 0 ? "+" : ""}${diff.toFixed(1)}`}
              </span>
            </div>
          );
        })}
      </div>
      <Legend expected={expected} min={Math.min(...counts)} max={Math.max(...counts)} compact={compact} />
    </div>
  );
};

const Legend = ({ expected, min, max, compact }) => (
  <div className="mt-4">
    <div className="h-2 rounded-full" style={{ background: `linear-gradient(90deg, rgba(${COLD},0.9), rgba(${COLD},0.15) 45%, rgba(${WARM},0.15) 55%, rgba(${WARM},0.6) 75%, rgba(${HOT},0.9))` }} />
    <div className="flex justify-between gap-2 mt-1.5 text-[10px] sm:text-[11px] text-slate-500 font-mono">
      <span className="whitespace-nowrap">{compact ? `az ${min}` : `Soğuk · en az ${min}`}</span>
      <span className="whitespace-nowrap">{compact ? `≈${expected.toFixed(1)}` : `beklenen ${expected.toFixed(1)}`}</span>
      <span className="whitespace-nowrap">{compact ? `çok ${max}` : `en çok ${max} · Sıcak`}</span>
    </div>
  </div>
);

const HeatMap = ({ game, stats }) => {
  const [metric, setMetric] = useState("count");
  const n = stats.total_draws;
  const mainCols = game.max > 40 ? "grid-cols-6 sm:grid-cols-10" : "grid-cols-6 sm:grid-cols-9 lg:grid-cols-12";
  const toggle = (
    <div className="inline-flex p-1 rounded-full bg-slate-900/70 border border-slate-800 text-xs font-semibold" role="group" aria-label="Hücrede gösterilen">
      {[["count", "Çıkma sayısı"], ["diff", "Beklenenden fark"]].map(([id, label]) => (
        <button key={id} data-testid={`heatmap-metric-${id}`} onClick={() => setMetric(id)} aria-pressed={metric === id}
          className={`px-3 py-1.5 rounded-full transition-colors ${metric === id ? "bg-amber-500 text-ink" : "text-slate-400 hover:text-slate-200"}`}>{label}</button>
      ))}
    </div>
  );
  return (
    <Panel testId="heatmap-section" title="Sıcak Sayı Haritası" icon={Flame} delay={140} action={toggle}
      desc={`${n} ${game.label} çekilişinde her sayının çıkma sıklığı. Beklenenden sık çıkanlar sıcak, seyrek çıkanlar soğuk renkte; ayrıntı için hücrenin üzerine gelin.`}>
      {game.bonusMax ? (
        <div className="grid lg:grid-cols-[3fr_1fr] gap-6 lg:gap-8">
          <div>
            <Label>Ana sayılar · 1–{game.max}</Label>
            <div className="mt-3"><Grid testId="heatmap-main" rows={stats.main} draws={n} pick={game.pick} max={game.max} cols={mainCols} metric={metric} /></div>
          </div>
          <div>
            <Label>Artı top · 1–{game.bonusMax}</Label>
            <div className="mt-3"><Grid testId="heatmap-bonus" rows={stats.bonus} draws={n} pick={1} max={game.bonusMax} cols="grid-cols-7 lg:grid-cols-4" bonus compact metric={metric} /></div>
          </div>
        </div>
      ) : (
        <Grid testId="heatmap-main" rows={stats.main} draws={n} pick={game.pick} max={game.max} cols={mainCols} metric={metric} />
      )}
    </Panel>
  );
};

export default HeatMap;
