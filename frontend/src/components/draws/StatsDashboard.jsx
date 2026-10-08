import { BarChart3, Flame, Snowflake, Hourglass, Trophy, Sigma } from "lucide-react";
import { Panel, Label } from "@/components/Panel";
import { Ball } from "@/components/Ball";
import FreqChart from "@/components/draws/FreqChart";

const Kpi = ({ icon: Icon, label, value, sub, testId }) => (
  <div className="panel p-5" data-testid={testId}>
    <div className="flex items-center gap-2"><Icon className="h-4 w-4 text-amber-400" /><Label>{label}</Label></div>
    <p className="font-mono font-bold text-3xl text-slate-50 mt-3 tabular-nums" data-testid={`${testId}-value`}>{value}</p>
    {sub && <p className="text-xs text-slate-500 mt-1">{sub}</p>}
  </div>
);

const NumList = ({ title, icon: Icon, rows, render, bonus, testId }) => (
  <div data-testid={testId} className="rounded-xl border border-slate-800 bg-slate-950/40 p-4">
    <div className="flex items-center gap-2 mb-3"><Icon className="h-4 w-4 text-slate-400" /><Label>{title}</Label></div>
    <ul className="space-y-2">
      {rows.map((r) => (
        <li key={r.number} className="flex items-center justify-between gap-3">
          <Ball n={r.number} bonus={bonus} size="sm" />
          <span className="font-mono text-sm text-slate-300 tabular-nums">{render(r)}</span>
        </li>
      ))}
    </ul>
  </div>
);

const StatsDashboard = ({ stats }) => {
  const n = stats.total_draws;
  if (!n) {
    return (
      <Panel testId="stats-dashboard" title="İstatistik Paneli" icon={BarChart3} delay={120}>
        <p data-testid="stats-empty" className="text-sm text-slate-500 text-center py-8">İstatistik için en az bir çekiliş girin</p>
      </Panel>
    );
  }
  const top = stats.most_frequent[0], low = stats.least_frequent[0];
  return (
    <div className="space-y-6" data-testid="stats-dashboard">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 rise">
        <Kpi testId="kpi-total-draws" icon={Trophy} label="Toplam Çekiliş" value={n} sub={`${stats.pool_exact_hits} tanesi havuzda birebir`} />
        <Kpi testId="kpi-most" icon={Flame} label="En Çok Çıkan" value={top.number} sub={`${top.count} kez · %${top.percent}`} />
        <Kpi testId="kpi-least" icon={Snowflake} label="En Az Çıkan" value={low.number} sub={`${low.count} kez · %${low.percent}`} />
        <Kpi testId="kpi-avg-sum" icon={Sigma} label="Ort. Toplam" value={stats.avg_sum} sub={`Ort. tek sayı: ${stats.avg_odd} / 5`} />
      </div>
      <Panel testId="frequency-section" title="Sayı Frekansları" desc="Ana sayılar (1–34) ve artı top (1–14) kaç kez çıktı" icon={BarChart3} delay={160}>
        <div className="grid lg:grid-cols-[2fr_1fr] gap-6">
          <FreqChart data={stats.main} testId="main-freq-chart" />
          <FreqChart data={stats.bonus} bonus testId="bonus-freq-chart" />
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-6">
          <NumList testId="list-most" title="En Çok Çıkan 5" icon={Flame} rows={stats.most_frequent} render={(r) => `${r.count} kez`} />
          <NumList testId="list-least" title="En Az Çıkan 5" icon={Snowflake} rows={stats.least_frequent} render={(r) => `${r.count} kez`} />
          <NumList testId="list-overdue" title="En Uzun Süredir Çıkmayan" icon={Hourglass} rows={stats.most_overdue} render={(r) => `${r.draws_since} çekiliş`} />
          <NumList testId="list-bonus" title="Artı Top: Çok / Az" icon={Trophy} bonus rows={[...stats.bonus_most, ...stats.bonus_least]} render={(r) => `${r.count} kez`} />
        </div>
      </Panel>
    </div>
  );
};

export default StatsDashboard;
