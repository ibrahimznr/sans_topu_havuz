import { useState } from "react";
import { SlidersHorizontal, Loader2, Wand2, AlertTriangle } from "lucide-react";
import { Panel, Label } from "@/components/Panel";

const MAX_N = 278256;
const MEAN_TYPES = [
  { v: "none", l: "Yok / Serbest" },
  { v: "arithmetic", l: "Aritmetik Ortalama" },
  { v: "geometric", l: "Geometrik Ortalama" },
  { v: "harmonic", l: "Harmonik Ortalama" },
];
const DISTS = [
  { v: "stochastic", l: "Rastgele (Stokastik)", d: "Hedefi tutturan değişken, sapmalı tamsayılar" },
  { v: "homogeneous", l: "Homojenize (Düzgün)", d: "Ortalamaya uzaklıklar eşit ve dengeli dağılır" },
];

const Field = ({ label, children }) => (
  <label className="flex flex-col gap-2"><Label>{label}</Label>{children}</label>
);

const warningFor = ({ min, max, count, meanType, target }) => {
  const lo = Number(min), hi = Number(max), n = Number(count), t = Number(target);
  if (min === "" || max === "" || count === "") return "Min, Max ve Adet alanları zorunludur.";
  if (!Number.isInteger(lo) || !Number.isInteger(hi) || !Number.isInteger(n)) return "Min, Max ve Adet tam sayı olmalıdır.";
  if (lo > hi) return "Min değeri Max değerinden büyük olamaz.";
  if (n < 1 || n > MAX_N) return `Adet 1 ile ${MAX_N.toLocaleString("tr-TR")} arasında olmalıdır.`;
  if (n > hi - lo + 1) return `Aralıkta yalnızca ${(hi - lo + 1).toLocaleString("tr-TR")} benzersiz tam sayı var.`;
  if (meanType === "none") return null;
  if (target === "" || Number.isNaN(t)) return "Hedef ortalama değeri girilmelidir.";
  if (t < lo || t > hi) return "Hedef ortalama değeri [Min, Max] aralığının dışında olamaz.";
  if (meanType !== "arithmetic" && lo < 1) return "Geometrik ve harmonik ortalama için Min en az 1 olmalıdır.";
  return null;
};

const IdForm = ({ onSubmit, loading, blocked }) => {
  const [form, setForm] = useState({ min: "1", max: "278256", count: "100", meanType: "none", target: "76699", dist: "stochastic" });
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const warning = warningFor(form);

  const submit = (e) => {
    e.preventDefault();
    if (warning) return;
    onSubmit({
      min_value: Number(form.min), max_value: Number(form.max), count: Number(form.count),
      mean_type: form.meanType, target_mean: form.meanType === "none" ? null : Number(form.target), distribution: form.dist,
    });
  };

  return (
    <Panel testId="id-form-section" title="Üretim Parametreleri" desc="Aralık, adet ve istatistiksel hedefi belirleyin" icon={SlidersHorizontal} delay={60}>
      <form onSubmit={submit} className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Field label="Min"><input data-testid="id-min-input" type="number" step="1" value={form.min} onChange={set("min")} className="field" /></Field>
          <Field label="Max"><input data-testid="id-max-input" type="number" step="1" value={form.max} onChange={set("max")} className="field" /></Field>
          <Field label={`Adet (N ≤ ${MAX_N.toLocaleString("tr-TR")})`}><input data-testid="id-count-input" type="number" step="1" min={1} max={MAX_N} value={form.count} onChange={set("count")} className="field" /></Field>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Hedef Ortalama Tipi">
            <select data-testid="id-mean-type-select" value={form.meanType} onChange={set("meanType")} className="field">
              {MEAN_TYPES.map((m) => <option key={m.v} value={m.v}>{m.l}</option>)}
            </select>
          </Field>
          <Field label="Hedef Ortalama Değeri">
            <input data-testid="id-target-input" type="number" step="any" value={form.target} onChange={set("target")} disabled={form.meanType === "none"} className="field disabled:opacity-40" placeholder="örn. 76699" />
          </Field>
        </div>
        <div>
          <Label>Dağılım Tipi</Label>
          <div className="grid sm:grid-cols-2 gap-3 mt-2" role="radiogroup">
            {DISTS.map((d) => (
              <button type="button" role="radio" aria-checked={form.dist === d.v} key={d.v} data-testid={`id-dist-${d.v}`}
                onClick={() => setForm((f) => ({ ...f, dist: d.v }))} className={`choice ${form.dist === d.v ? "is-on" : ""}`}>
                <span className="choice-dot" />
                <span className="text-left">
                  <span className="block text-sm font-semibold text-slate-100">{d.l}</span>
                  <span className="block text-xs text-slate-400 mt-0.5">{d.d}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
        {warning && (
          <div data-testid="id-form-warning" className="flex items-start gap-2 text-sm text-amber-200 bg-amber-500/10 border border-amber-500/30 rounded-xl px-4 py-3">
            <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" /> {warning}
          </div>
        )}
        <button data-testid="id-generate-button" type="submit" disabled={loading || blocked || !!warning} className="btn btn-primary btn-lg w-full justify-center">
          {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Wand2 className="h-5 w-5" />}
          {loading ? "Üretiliyor..." : "ID Listesi Üret"}
        </button>
      </form>
    </Panel>
  );
};

export default IdForm;
