import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from "recharts";

const FreqChart = ({ data, bonus = false, testId }) => {
  const max = Math.max(...data.map((d) => d.count), 1);
  const min = Math.min(...data.map((d) => d.count));
  const color = (c) => (c === max ? (bonus ? "#f43f5e" : "#f59e0b") : c === min ? "#334155" : bonus ? "#9f1239" : "#2563eb");
  return (
    <div data-testid={testId} className="h-64">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 4, left: -24, bottom: 0 }}>
          <XAxis dataKey="number" tick={{ fill: "#94a3b8", fontSize: 10 }} interval={data.length > 40 ? "preserveStartEnd" : 0} minTickGap={2} tickLine={false} axisLine={{ stroke: "#1e293b" }} />
          <YAxis allowDecimals={false} tick={{ fill: "#64748b", fontSize: 10 }} tickLine={false} axisLine={false} />
          <Tooltip cursor={{ fill: "rgba(148,163,184,0.08)" }}
            contentStyle={{ background: "#0f172a", border: "1px solid #334155", borderRadius: 10, color: "#e2e8f0", fontSize: 12 }}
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
