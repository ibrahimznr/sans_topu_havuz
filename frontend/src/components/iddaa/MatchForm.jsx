import { useState } from "react";
import { Loader2, Plus, Save, X } from "lucide-react";
import { toast } from "sonner";
import { Label } from "@/components/Panel";
import { CUSTOM, MARKETS, parseDecimal } from "@/lib/iddaa";

const key = (market, pick) => `${market}|${pick}`;
const oddText = (n) => String(n).replace(".", ",");
const today = () => new Date().toLocaleDateString("sv-SE"); // yerel YYYY-AA-GG

const initial = (m) => ({
  info: { code: m?.code || "", league: m?.league || "", home: m?.home || "", away: m?.away || "", match_date: m?.match_date || today(), match_time: m?.match_time || "" },
  odds: Object.fromEntries((m?.predictions || []).filter((p) => p.market !== CUSTOM).map((p) => [key(p.market, p.pick), oddText(p.odd)])),
  custom: (m?.predictions || []).filter((p) => p.market === CUSTOM).map((p) => ({ pick: p.pick, odd: oddText(p.odd) })),
});

const Field = ({ label, className = "", ...props }) => (
  <label className={`block min-w-0 ${className}`}>
    <span className="block text-xs text-slate-400 mb-1">{label}</span>
    <input className={`field w-full ${["date", "time"].includes(props.type) ? "!px-2.5 text-sm" : ""}`} {...props} />
  </label>
);

// Maç bilgisi + oranlar. onSubmit(body) başarılıysa true döner; giriş yoksa form içeriği korunur.
const MatchForm = ({ match = null, onSubmit, onCancel }) => {
  const [form, setForm] = useState(() => initial(match));
  const [market, setMarket] = useState("MS");
  const [busy, setBusy] = useState(false);
  const { info, odds, custom } = form;

  const setInfo = (k) => (e) => setForm((f) => ({ ...f, info: { ...f.info, [k]: e.target.value } }));
  const setOdd = (k, v) => setForm((f) => ({ ...f, odds: { ...f.odds, [k]: v } }));
  const setCustom = (upd) => setForm((f) => ({ ...f, custom: upd(f.custom) }));
  const editCustom = (i, k) => (e) => { const v = e.target.value; setCustom((l) => l.map((c, j) => (j === i ? { ...c, [k]: v } : c))); };

  const filled = (m) => (m.id === CUSTOM ? custom.filter((c) => c.pick.trim()).length : m.picks.filter((p) => (odds[key(m.id, p)] || "").trim()).length);
  const tabs = [...MARKETS, { id: CUSTOM, label: "Diğer" }];
  const active = MARKETS.find((m) => m.id === market);

  const submit = async (e) => {
    e.preventDefault();
    const rows = [
      ...MARKETS.flatMap((m) => m.picks.map((p) => ({ market: m.id, pick: p, text: odds[key(m.id, p)] || "", title: `${m.label} ${p}` }))).filter((r) => r.text.trim()),
      ...custom.filter((c) => c.pick.trim() || c.odd.trim()).map((c) => ({ market: CUSTOM, pick: c.pick.trim(), text: c.odd, title: c.pick.trim() || "Diğer" })),
    ];
    const predictions = [];
    for (const r of rows) {
      const odd = parseDecimal(r.text);
      if (!r.pick) return toast.error("Diğer bölümünde tahmin metnini yazın");
      if (odd === null || odd < 1 || odd > 1000) return toast.error(`${r.title}: geçerli bir oran girin (örn. 1,85)`);
      predictions.push({ market: r.market, pick: r.pick, odd });
    }
    setBusy(true);
    const ok = await onSubmit({ ...info, league: info.league.trim() || null, match_time: info.match_time || null, predictions });
    setBusy(false);
    // Sıradaki maç için lig ve tarih kalır
    if (ok && !match) setForm({ ...initial(null), info: { ...initial(null).info, league: info.league, match_date: info.match_date } });
    return undefined;
  };

  return (
    <form onSubmit={submit} data-testid="iddaa-match-form" className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Field label="Resmî kupon kodu" data-testid="iddaa-code" required inputMode="numeric" pattern="[0-9]{1,10}" maxLength={10} title="Yalnızca rakam" value={info.code} onChange={setInfo("code")} placeholder="örn. 12345" />
        <Field label="Lig (isteğe bağlı)" data-testid="iddaa-league" maxLength={60} value={info.league} onChange={setInfo("league")} />
        <Field label="Tarih" data-testid="iddaa-date" type="date" required value={info.match_date} onChange={setInfo("match_date")} />
        <Field label="Saat (isteğe bağlı)" data-testid="iddaa-time" type="time" value={info.match_time} onChange={setInfo("match_time")} />
        <Field label="Ev sahibi" className="col-span-2" data-testid="iddaa-home" required maxLength={60} value={info.home} onChange={setInfo("home")} />
        <Field label="Deplasman" className="col-span-2" data-testid="iddaa-away" required maxLength={60} value={info.away} onChange={setInfo("away")} />
      </div>

      <div>
        <Label>Tahminler ve oranlar</Label>
        <p className="text-xs text-slate-500 mt-1">Bahis türünü seçip yalnızca kullanacağınız oranları yazın; boş kalanlar kaydedilmez.</p>
        <div className="flex flex-wrap gap-1.5 mt-3">
          {tabs.map((m) => {
            const n = filled(m);
            return (
              <button key={m.id} type="button" data-testid={`iddaa-market-${m.id}`} onClick={() => setMarket(m.id)} aria-pressed={market === m.id}
                className={`px-3 h-9 rounded-full border text-xs font-semibold ${market === m.id ? "bg-amber-500 border-amber-500 text-ink" : "border-slate-700 text-slate-300 hover:border-amber-500"}`}>
                {m.label}{n > 0 && <span className="ml-1.5 font-mono opacity-80">({n})</span>}
              </button>
            );
          })}
        </div>
        {active ? (
          <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-3 mt-4">
            {active.picks.map((p) => (
              <Field key={key(active.id, p)} label={p} data-testid={`iddaa-odd-${active.id}-${p}`} inputMode="decimal" placeholder="Oran" value={odds[key(active.id, p)] || ""} onChange={(e) => setOdd(key(active.id, p), e.target.value)} />
            ))}
          </div>
        ) : (
          <div className="mt-4 space-y-2">
            <p className="text-xs text-slate-500">Listede olmayan bahisler (handikap, korner, kart…). Bunların tutup tutmadığını Maç Sonuçları sayfasında siz işaretlersiniz.</p>
            {custom.map((c, i) => (
              <div key={i} className="flex gap-2">
                <input className="field flex-1 min-w-0" data-testid={`iddaa-custom-pick-${i}`} aria-label="Tahmin" placeholder="örn. Korner 9,5 Üst" maxLength={60} value={c.pick} onChange={editCustom(i, "pick")} />
                <input className="field w-24" data-testid={`iddaa-custom-odd-${i}`} aria-label="Oran" placeholder="Oran" inputMode="decimal" value={c.odd} onChange={editCustom(i, "odd")} />
                <button type="button" onClick={() => setCustom((l) => l.filter((_, j) => j !== i))} aria-label="Tahmini kaldır" className="p-2 text-slate-400 hover:text-rose-300"><X className="h-4 w-4" /></button>
              </div>
            ))}
            <button type="button" data-testid="iddaa-custom-add" onClick={() => setCustom((l) => [...l, { pick: "", odd: "" }])} className="btn btn-ghost"><Plus className="h-4 w-4" />Tahmin ekle</button>
          </div>
        )}
      </div>

      <div className="flex gap-2">
        <button type="submit" data-testid="iddaa-match-save" disabled={busy} className="btn btn-primary">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}{match ? "Değişiklikleri Kaydet" : "Maçı Kaydet"}
        </button>
        {onCancel && <button type="button" onClick={onCancel} className="btn btn-ghost">Vazgeç</button>}
      </div>
    </form>
  );
};

export default MatchForm;
