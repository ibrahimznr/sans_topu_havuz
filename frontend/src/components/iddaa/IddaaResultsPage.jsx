import { useState } from "react";
import { ClipboardCheck, Loader2, Save, Ticket } from "lucide-react";
import { toast } from "sonner";
import { Panel } from "@/components/Panel";
import { AuthForm } from "@/components/coupon/CouponDock";
import { confirmAction } from "@/components/ConfirmBar";
import { PageTitle } from "@/components/iddaa/IddaaPage";
import { CouponCard, Score } from "@/components/iddaa/IddaaSlip";
import { STATES, fmtWhen, marketLabel, useIddaa } from "@/lib/iddaa";

const SCORES = ["ht_home", "ht_away", "ft_home", "ft_away"];

const ScorePair = ({ label, a, b, form, set, code }) => (
  <div>
    <p className="text-xs text-slate-400 mb-1">{label}</p>
    <div className="flex items-center gap-1.5">
      {[a, b].map((k, i) => (
        <span key={k} className="flex items-center gap-1.5">
          {i === 1 && <span className="text-slate-500">-</span>}
          <input data-testid={`iddaa-score-${code}-${k}`} aria-label={`${label} ${i ? "deplasman" : "ev sahibi"}`} inputMode="numeric" maxLength={2} disabled={form.void}
            value={form[k]} onChange={(e) => set(k, e.target.value.replace(/\D/g, ""))} className="field w-14 !px-2 text-center font-mono disabled:opacity-40" />
        </span>
      ))}
    </div>
  </div>
);

const formOf = (r) => ({
  void: !!r?.void,
  ...Object.fromEntries(SCORES.map((k) => [k, r?.[k] != null ? String(r[k]) : ""])),
  custom: Object.fromEntries((r?.custom || []).map((c) => [c.pick, c.won])),
});

const ResultRow = ({ m, send }) => {
  const r = m.result;
  const [editing, setEditing] = useState(!r);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState(() => formOf(r));
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const save = async (e) => {
    e.preventDefault();
    if (!form.void && (form.ft_home === "" || form.ft_away === "")) { toast.error("Maç sonu skorunu girin"); return; }
    setBusy(true);
    const ok = await send("put", `/matches/${m.id}/result`, {
      void: form.void,
      ...Object.fromEntries(SCORES.map((k) => [k, form.void || form[k] === "" ? null : Number(form[k])])),
      custom: form.void ? [] : m.custom_picks.filter((p) => form.custom[p] !== undefined).map((p) => ({ pick: p, won: form.custom[p] })),
    }, { ok: "Sonuç kaydedildi", error: "Sonuç kaydedilemedi" });
    setBusy(false);
    if (ok) setEditing(false);
  };
  const clear = async () => {
    if (!(await confirmAction({ title: `${m.home} - ${m.away} sonucu silinsin mi?`, message: "Bu maçı içeren kuponlar yeniden sonuç bekler.", confirmText: "Sonucu Sil", tone: "warning" }))) return;
    send("delete", `/matches/${m.id}/result`, undefined, { ok: "Sonuç silindi", error: "Sonuç silinemedi" });
  };

  return (
    <article data-testid={`iddaa-result-${m.code}`} className="rounded-xl border border-slate-800 bg-slate-950/40 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold text-slate-100 break-words">{m.home} - {m.away}</p>
          <p className="text-xs text-slate-500 mt-0.5 break-words"><span className="font-mono">{m.code}</span> · {fmtWhen(m)}{m.league ? ` · ${m.league}` : ""} · {m.coupon_count ? `${m.coupon_count} kuponda` : "kuponda yok"}</p>
        </div>
        {!editing && (
          <div className="flex items-center gap-3 text-sm">
            <Score result={r} />
            <button type="button" onClick={() => setEditing(true)} data-testid={`iddaa-result-edit-${m.code}`} className="text-xs font-semibold text-amber-400 hover:text-amber-300">Düzenle</button>
            <button type="button" onClick={clear} data-testid={`iddaa-result-clear-${m.code}`} className="text-xs font-semibold text-slate-400 hover:text-rose-300">Sil</button>
          </div>
        )}
      </div>

      {editing ? (
        <form onSubmit={save} className="mt-4 space-y-4">
          <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
            <ScorePair label="İlk yarı" a="ht_home" b="ht_away" form={form} set={set} code={m.code} />
            <ScorePair label="Maç sonu" a="ft_home" b="ft_away" form={form} set={set} code={m.code} />
            <label className="flex items-center gap-2 text-sm text-slate-300 min-h-10">
              <input type="checkbox" data-testid={`iddaa-void-${m.code}`} checked={form.void} onChange={(e) => set("void", e.target.checked)} className="h-4 w-4 accent-amber-500" />
              Ertelendi / iptal
            </label>
          </div>
          {!form.void && m.custom_picks.map((p) => (
            <div key={p} className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-slate-300 break-words min-w-0">{p}</span>
              {[[true, "won"], [false, "lost"]].map(([v, s]) => (
                <button key={s} type="button" data-testid={`iddaa-custom-${s}-${m.code}`} aria-pressed={form.custom[p] === v} onClick={() => set("custom", { ...form.custom, [p]: v })}
                  className={`h-8 px-3 rounded-full border text-xs font-semibold ${form.custom[p] === v ? STATES[s].cls : "border-slate-700 text-slate-400"}`}>{STATES[s].label}</button>
              ))}
            </div>
          ))}
          <div className="flex gap-2">
            <button type="submit" data-testid={`iddaa-result-save-${m.code}`} disabled={busy} className="btn btn-primary">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}Sonucu Kaydet</button>
            {r && <button type="button" onClick={() => { setForm(formOf(r)); setEditing(false); }} className="btn btn-ghost">Vazgeç</button>}
          </div>
        </form>
      ) : m.predictions.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mt-3">
          {m.predictions.map((p) => (
            <span key={`${p.market}-${p.pick}`} title={STATES[p.state].label} className={`rounded-full border px-2.5 py-1 text-[11px] ${STATES[p.state].cls}`}>{marketLabel(p.market)}: <b>{p.pick}</b> · {STATES[p.state].label}</span>
          ))}
        </div>
      )}
    </article>
  );
};

const FILTERS = [["pending", "Bekleyen"], ["done", "Sonuçlanan"]];

const IddaaResultsPage = ({ onMatches }) => {
  const { user, authReady, matches, coupons, loading, send } = useIddaa();
  const [filter, setFilter] = useState("pending");
  const by = { pending: matches.filter((m) => !m.result), done: matches.filter((m) => m.result).reverse() };
  const list = by[filter];
  const settled = coupons.filter((c) => c.settled > 0);

  const tabs = (
    <div className="inline-flex p-1 rounded-full bg-slate-900/70 border border-slate-800 text-xs font-semibold">
      {FILTERS.map(([id, label]) => (
        <button key={id} type="button" data-testid={`iddaa-filter-${id}`} aria-pressed={filter === id} onClick={() => setFilter(id)}
          className={`px-3 py-1.5 rounded-full ${filter === id ? "bg-amber-500 text-ink" : "text-slate-400 hover:text-slate-200"}`}>{label} ({by[id].length})</button>
      ))}
    </div>
  );

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-28 space-y-6" data-testid="iddaa-results-page">
      <PageTitle title="Maç" accent="Sonuçları" desc="Skorları elle girin; kuponlarınızdaki tahminlerin tutup tutmadığı kendiliğinden hesaplanır ve sonuç kuponu oluşur." />
      {!authReady ? null : !user ? (
        <Panel testId="iddaa-results-auth" title="Giriş yapın" desc="Maç sonuçları ve sonuç kuponları hesabınıza kaydedilir." icon={ClipboardCheck}>
          <div className="max-w-sm"><AuthForm purpose="Maç sonuçlarını girmek için" /></div>
        </Panel>
      ) : (
        <>
          <Panel testId="iddaa-results" title="Skorlar" desc="İlk yarı skoru isteğe bağlıdır; ilk yarı tahminleri için gerekir. Ertelenen maçın oranı 1,00 sayılır." icon={ClipboardCheck} action={tabs}>
            {loading && !matches.length ? <Loader2 className="h-6 w-6 animate-spin text-amber-400 mx-auto" /> : list.length ? (
              <div className="grid lg:grid-cols-2 gap-3 items-start">{list.map((m) => <ResultRow key={`${m.id}-${!!m.result}`} m={m} send={send} />)}</div>
            ) : (
              <div className="text-center py-6 text-sm text-slate-500">
                {filter === "pending" ? "Sonucu beklenen maç yok." : "Henüz sonuç girilmedi."}
                {!matches.length && <button type="button" onClick={onMatches} className="block mx-auto mt-2 text-amber-400 hover:text-amber-300">Maç ekle →</button>}
              </div>
            )}
          </Panel>
          <Panel testId="iddaa-result-coupons" title="Sonuç Kuponları" desc="En az bir maçının sonucu girilmiş kuponlar." icon={Ticket}>
            {settled.length ? <div className="grid lg:grid-cols-2 gap-3 items-start">{settled.map((c) => <CouponCard key={c.id} coupon={c} send={send} result />)}</div>
              : <p className="text-sm text-slate-500 text-center py-6">Kuponunuzdaki bir maçın sonucunu girince sonuç kuponu burada görünür.</p>}
          </Panel>
        </>
      )}
    </main>
  );
};

export default IddaaResultsPage;
