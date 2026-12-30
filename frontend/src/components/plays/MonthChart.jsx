import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { money } from "@/lib/money";
import { MONTHS, monthLabel } from "@/lib/plays";

const NAMES = { spent: "Harcama", won: "Kazanç" };
const compact = (v) => (v >= 10000 ? `${(v / 1000).toLocaleString("tr-TR")} B` : v.toLocaleString("tr-TR"));

const MonthChart = ({ months }) => (
  <div data-testid="plays-chart">
    <div className="h-64" role="img" aria-label="Son 12 ayın harcama ve kazancı; tutarlar aşağıdaki tabloda">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={months} margin={{ top: 8, right: 4, left: -8, bottom: 0 }} barGap={2} barCategoryGap="25%">
          <CartesianGrid vertical={false} stroke="rgb(var(--slate-800))" />
          <XAxis dataKey="month" tickFormatter={(m) => MONTHS[Number(m.slice(5)) - 1].slice(0, 3)} tick={{ fill: "rgb(var(--slate-400))", fontSize: 11 }} tickLine={false} axisLine={{ stroke: "rgb(var(--slate-700))" }} minTickGap={2} />
          <YAxis tickFormatter={compact} tick={{ fill: "rgb(var(--slate-400))", fontSize: 11 }} tickLine={false} axisLine={false} width={56} />
          <Tooltip cursor={{ fill: "rgba(148,163,184,0.1)" }} labelFormatter={monthLabel} formatter={(v, k) => [money(v), NAMES[k]]}
            contentStyle={{ background: "rgb(var(--slate-900))", border: "1px solid rgb(var(--slate-700))", borderRadius: 10, fontSize: 12 }}
            labelStyle={{ color: "rgb(var(--slate-100))" }} itemStyle={{ color: "rgb(var(--slate-200))" }} />
          <Legend align="left" verticalAlign="top" height={32} iconType="square" iconSize={10} formatter={(k) => <span style={{ color: "rgb(var(--slate-300))", fontSize: 12 }}>{NAMES[k]}</span>} />
          <Bar dataKey="spent" fill="var(--plays-spent)" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
          <Bar dataKey="won" fill="var(--plays-won)" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
    <details className="mt-3 text-sm">
      <summary className="cursor-pointer text-xs font-semibold text-slate-400">Tablo olarak göster</summary>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full text-xs text-right tabular-nums">
          <thead><tr className="text-slate-500"><th className="py-1.5 text-left font-semibold">Ay</th><th className="font-semibold">Harcama</th><th className="font-semibold">Kazanç</th><th className="font-semibold">Net</th></tr></thead>
          <tbody>{months.map((m) => <tr key={m.month} className="border-t border-slate-800 text-slate-300"><td className="py-1.5 text-left">{monthLabel(m.month)}</td><td>{money(m.spent)}</td><td>{money(m.won)}</td><td>{money(m.net)}{m.pending ? " *" : ""}</td></tr>)}</tbody>
        </table>
        {months.some((m) => m.pending) && <p className="mt-2 text-xs text-slate-500">* Sonuç ya da ikramiye tutarı beklenen kayıt var, net kesin değil.</p>}
      </div>
    </details>
  </div>
);

export default MonthChart;
