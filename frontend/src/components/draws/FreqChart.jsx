import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from "recharts";

const FreqChart = ({ data, bonus = false, testId }) => {
  const max = Math.max(...data.map((d) => d.count), 1);
  const min = Math.min(...data.map((d) => d.count));
  const color = (c) => (c === max ? (bonus ? "#f43f5e" : "#f59e0b") : c === min ? "rgb(var(--slate-700))" : bonus ? "#9f1239" : "#2563eb");
  return (
    <div data-testid={testId} className="h-64">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 4, left: -24, bottom: 0 }}>
          <XAxis dataKey="number" tick={{ fill: "rgb(var(--slate-400))", fontSize: 10 }} interval={data.length > 40 ? "preserveStartEnd" : 0} minTickGap={2} tickLine={false} axisLine={{ stroke: "rgb(var(--slate-800))" }} />
          <YAxis allowDecimals={false} tick={{ fill: "rgb(var(--slate-500))", fontSize: 10 }} tickLine={false} axisLine={false} />
          <Tooltip cursor={{ fill: "rgba(148,163,184,0.08)" }}
            contentStyle={{ background: "rgb(var(--slate-900))", border: "1px solid rgb(var(--slate-700))", borderRadius: 10, color: "rgb(var(--slate-200))", fontSize: 12 }}
            formatter={(v) => [`${v} kez`, bonus ? "Artı top" : "Ana sayı"]} labelFormatter={(l) => `Sayı ${l}`} />
          <Bar dataKey="count" radius={[4, 4, 0, 0]}>
            {data.map((d) => <Cell key={d.number} fill={color(d.count)} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
};

export default FreqChart;
