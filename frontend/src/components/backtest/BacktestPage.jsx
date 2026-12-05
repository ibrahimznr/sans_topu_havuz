import { useEffect, useState } from "react";
import { toast } from "sonner";
import { FlaskConical, Loader2, Play, Info } from "lucide-react";
import { backtestApi, fmt } from "@/lib/api";
import { Panel, Label } from "@/components/Panel";

const TIERS = ["5+1", "5", "4+1", "4", "3+1", "3", "2+1", "1+1"];
const STRATS = [
  { id: "rastgele", l: "Tamamen rastgele" },
  { id: "yontem_aritmetik", l: "Senin yöntemin (aritmetik)" },
  { id: "yontem_geometrik", l: "Senin yöntemin (geometrik)" },
  { id: "yontem_harmonik", l: "Senin yöntemin (harmonik)" },
];

const num = (v, d = 2) => Number(v).toLocaleString("tr-TR", { maximumFractionDigits: d });
const tl = (v) => `${Number(v).toLocaleString("tr-TR", { maximumFractionDigits: 0 })} ₺`;

const Field = ({ label, children }) => (
  <label className="flex flex-col gap-2"><Label>{label}</Label>{children}</label>
);

const verdict = (z) => {
  const a = Math.abs(z);
  if (a < 2) return { t: "Rastgeleden farksız", c: "text-slate-300" };
  return z > 0 ? { t: "Beklenenden fazla (tekrar test et)", c: "text-emerald-400" } : { t: "Beklenenden az", c: "text-rose-400" };
};

const BacktestPage = () => {
  const [meta, setMeta] = useState(null);
  const [form, setForm] = useState({ count: "100", repeats: "20", min_history: "10", cost: "15" });
  const [prizes, setPrizes] = useState({});
  const [strats, setStrats] = useState(STRATS.map((s) => s.id));
  const [loading, setLoading] = useState(false);
  const [res, setRes] = useState(null);

  useEffect(() => {
    backtestApi.get("/meta").then(({ data }) => setMeta(data)).catch(() => toast.error("Sunucuya bağlanılamadı"));
  }, []);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const toggle = (id) => setStrats((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const run = async () => {
    if (!strats.length) return toast.error("En az bir yöntem seçin");
    setLoading(true);
    try {
      const body = {
        count: Number(form.count), repeats: Number(form.repeats), min_history: Number(form.min_history),
        cost_per_combo: Number(form.cost), strategies: strats,
        prizes: Object.fromEntries(Object.entries(prizes).filter(([, v]) => v !== "").map(([k, v]) => [k, Number(v)])),
      };
      const { data } = await backtestApi.post("/run", body, { timeout: 600000 });
      setRes(data);
    } catch (e) {
      toast.error(e.response?.data?.detail || "Test çalıştırılamadı");
    } finally {
      setLoading(false);
    }
  };

  const hasPrizes = Object.values(prizes).some((v) => v !== "" && Number(v) > 0);

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-20 space-y-6" data-testid="backtest-page">
      <section className="rise pt-10 sm:pt-14 pb-2">
        <Label>Geriye Dönük Test</Label>
        <h1 className="font-display text-4xl sm:text-5xl font-black tracking-tight text-slate-50 mt-3 leading-[1.02]">
          Yöntem <span className="text-amber-400">Laboratuvarı</span>
        </h1>
        <p className="text-slate-400 mt-4 max-w-2xl leading-relaxed">
          Seçtiğin yöntemler geçmiş çekilişlerde hafta hafta oynatılır. Her hafta yalnızca o haftadan önceki veriler kullanılır.
          Sonuçlar tamamen rastgele seçimle ve teorik beklentiyle karşılaştırılır.
        </p>
      </section>

      <Panel title="Test Ayarları" icon={FlaskConical} desc={meta ? `Kayıtlı çekiliş: ${fmt(meta.draw_count)}` : ""} testId="backtest-form">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <Field label="Haftalık kombinasyon"><input className="field" type="number" min="1" max="1000" value={form.count} onChange={set("count")} data-testid="bt-count" /></Field>
          <Field label="Tekrar sayısı"><input className="field" type="number" min="1" max="200" value={form.repeats} onChange={set("repeats")} data-testid="bt-repeats" /></Field>
          <Field label="Min. geçmiş çekiliş"><input className="field" type="number" min="2" value={form.min_history} onChange={set("min_history")} data-testid="bt-min-history" /></Field>
          <Field label="Kombinasyon başı ₺"><input className="field" type="number" min="0" step="0.5" value={form.cost} onChange={set("cost")} data-testid="bt-cost" /></Field>
        </div>

        <div className="mt-6">
          <Label>Karşılaştırılacak yöntemler</Label>
          <div className="flex flex-wrap gap-2 mt-2">
            {STRATS.map((s) => (
              <button key={s.id} type="button" onClick={() => toggle(s.id)} data-testid={`bt-strat-${s.id}`}
                className={`btn ${strats.includes(s.id) ? "btn-primary" : "btn-ghost"}`}>{s.l}</button>
            ))}
          </div>
        </div>

        <details className="mt-6">
          <summary className="cursor-pointer text-sm text-slate-300">İkramiye tutarları (isteğe bağlı, ₺) — boş bırakılırsa yalnızca isabet sayıları gösterilir</summary>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-3">
            {TIERS.map((t) => (
              <Field key={t} label={t}>
                <input className="field" type="number" min="0" placeholder="₺" value={prizes[t] ?? ""} onChange={(e) => setPrizes((p) => ({ ...p, [t]: e.target.value }))} data-testid={`bt-prize-${t}`} />
              </Field>
            ))}
          </div>
        </details>

        <button className="btn btn-primary btn-lg mt-6" onClick={run} disabled={loading} data-testid="bt-run">
          {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Play className="h-5 w-5" />}
          {loading ? "Çalışıyor… (birkaç saniye – birkaç dakika)" : "Testi başlat"}
        </button>
      </Panel>

      {res && (
        <Panel title="Sonuçlar" icon={Info} testId="backtest-results"
          desc={`${res.weeks_tested} hafta × ${res.params.repeats} tekrar × ${res.params.count} kombinasyon = yöntem başına ${fmt(res.plays_per_strategy)} oyun`}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm font-mono">
              <thead>
                <tr className="text-slate-400 text-left border-b border-slate-800">
                  <th className="py-2 pr-4 font-sans">Kademe</th>
                  <th className="py-2 pr-4 font-sans">Teorik beklenen</th>
                  {res.results.map((r) => <th key={r.strategy} className="py-2 pr-4 font-sans">{r.label}</th>)}
                </tr>
              </thead>
              <tbody>
                {res.tier_names.map((t) => (
                  <tr key={t} className="border-b border-slate-800/60">
                    <td className="py-2 pr-4 text-amber-400">{t}</td>
                    <td className="py-2 pr-4 text-slate-400">{num(res.theory.tiers[t], 1)}</td>
                    {res.results.map((r) => <td key={r.strategy} className="py-2 pr-4">{fmt(r.tiers[t])}</td>)}
                  </tr>
                ))}
                <tr className="border-b border-slate-800 font-semibold">
                  <td className="py-2 pr-4">Toplam isabet</td>
                  <td className="py-2 pr-4 text-slate-400">{num(res.theory.total_wins, 0)} ± {num(2 * res.theory.total_wins_sd, 0)}</td>
                  {res.results.map((r) => <td key={r.strategy} className="py-2 pr-4">{fmt(r.total_wins)}</td>)}
                </tr>
                <tr className="border-b border-slate-800/60">
                  <td className="py-2 pr-4 font-sans">Değerlendirme</td>
                  <td />
                  {res.results.map((r) => {
                    const v = verdict(r.z_vs_theory);
                    return <td key={r.strategy} className={`py-2 pr-4 font-sans ${v.c}`}>{v.t}<span className="block text-[11px] text-slate-500">z = {num(r.z_vs_theory)}</span></td>;
                  })}
                </tr>
                {hasPrizes && (
                  <>
                    <tr className="border-b border-slate-800/60">
                      <td className="py-2 pr-4 font-sans">Toplam ikramiye</td>
                      <td className="py-2 pr-4 text-slate-400">{tl(res.theory.prize_total)}</td>
                      {res.results.map((r) => <td key={r.strategy} className="py-2 pr-4">{tl(r.prize_total)}</td>)}
                    </tr>
                    <tr className="border-b border-slate-800/60">
                      <td className="py-2 pr-4 font-sans">Toplam harcama</td>
                      <td className="py-2 pr-4 text-slate-400">{tl(res.results[0].cost_total)}</td>
                      {res.results.map((r) => <td key={r.strategy} className="py-2 pr-4">{tl(r.cost_total)}</td>)}
                    </tr>
                    <tr className="font-semibold">
                      <td className="py-2 pr-4 font-sans">Net</td>
                      <td className="py-2 pr-4 text-slate-400">{tl(res.theory.prize_total - res.results[0].cost_total)}</td>
                      {res.results.map((r) => <td key={r.strategy} className={`py-2 pr-4 ${r.net < 0 ? "text-rose-400" : "text-emerald-400"}`}>{tl(r.net)}</td>)}
                    </tr>
                  </>
                )}
              </tbody>
            </table>
          </div>

          <div className="mt-6 text-sm text-slate-400 space-y-2 leading-relaxed">
            <p><b className="text-slate-200">Nasıl okunur:</b> "Teorik beklenen", tamamen rastgele seçilmiş bu kadar kombinasyonun ortalamada tutturacağı sayıdır.
              Bir yöntemin toplamı ± aralığın içindeyse (|z| &lt; 2) rastgeleden ayırt edilemez. Dışına çıkarsa farklı bir tohumla tekrar çalıştır; şans eseri sapmalar ikinci testte genelde kaybolur.</p>
            {res.results.filter((r) => r.avg_bonus_hit_ids != null).slice(0, 1).map((r) => (
              <p key="h">Senin yönteminde her test haftasında ortalama <b className="text-slate-200">{num(r.avg_bonus_hit_ids, 1)}</b> "artı top tutan ID" bulundu;
                {" "}{fmt(r.fallback_weeks)} hafta-tekrarda 2'den az olduğu için tüm önceki ID'ler kullanıldı.</p>
            ))}
          </div>
        </Panel>
      )}
    </main>
  );
};

export default BacktestPage;
