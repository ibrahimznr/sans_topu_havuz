import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarPlus, ListChecks, Loader2, Pencil, Save, Ticket, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Panel, Label } from "@/components/Panel";
import { BlockNotice } from "@/components/plays/GuardNotice";
import { useCoupon } from "@/context/CouponContext";
import { AuthForm } from "@/components/coupon/CouponDock";
import { confirmAction } from "@/components/ConfirmBar";
import ExcelImport from "@/components/iddaa/ExcelImport";
import MatchForm from "@/components/iddaa/MatchForm";
import { CouponCard } from "@/components/iddaa/IddaaSlip";
import { CUSTOM, MARKETS, MAX_SELECTIONS, fmtMoney, fmtOdd, fmtWhen, marketLabel, parseDecimal, useIddaa } from "@/lib/iddaa";

const PICKS_KEY = "iddaa-selection"; // açık kupon: maç id → { market, pick }
const readPicks = () => {
  try {
    const v = JSON.parse(localStorage.getItem(PICKS_KEY));
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch { return {}; }
};

export const PageTitle = ({ title, accent, desc }) => (
  <section className="rise pt-10 sm:pt-14">
    <p className="text-[11px] font-semibold uppercase tracking-[0.25em] text-amber-400/90">İddaa</p>
    <h1 className="font-display text-4xl sm:text-5xl font-black tracking-tight text-slate-50 mt-3">{title} <span className="text-amber-400">{accent}</span></h1>
    <p className="text-slate-400 mt-3 max-w-2xl">{desc}</p>
  </section>
);

const MatchCard = ({ m, picked, onPick, onEdit, onDelete }) => {
  const groups = [...MARKETS.map((x) => x.id), CUSTOM].map((id) => [id, m.predictions.filter((p) => p.market === id)]).filter(([, l]) => l.length);
  return (
    <article data-testid={`iddaa-match-${m.code}`} className={`rounded-xl border p-4 ${picked ? "border-amber-500/50 bg-amber-500/[0.04]" : "border-slate-800 bg-slate-950/40"}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold text-slate-100 break-words">{m.home} - {m.away}</p>
          <p className="text-xs text-slate-500 mt-0.5 break-words"><span className="font-mono">{m.code}</span> · {fmtWhen(m)}{m.league ? ` · ${m.league}` : ""}</p>
        </div>
        <div className="flex shrink-0">
          <button type="button" onClick={onEdit} data-testid={`iddaa-edit-${m.code}`} title="Maçı düzenle" aria-label={`${m.home} - ${m.away} maçını düzenle`} className="p-2 text-slate-400 hover:text-amber-300"><Pencil className="h-4 w-4" /></button>
          <button type="button" onClick={onDelete} data-testid={`iddaa-delete-${m.code}`} title="Maçı sil" aria-label={`${m.home} - ${m.away} maçını sil`} className="p-2 text-slate-400 hover:text-rose-300"><Trash2 className="h-4 w-4" /></button>
        </div>
      </div>
      {groups.length ? (
        <div className="flex flex-wrap gap-x-5 gap-y-3 mt-3">
          {groups.map(([id, list]) => (
            <div key={id} className="min-w-0">
              <p className="text-[11px] text-slate-500 mb-1">{marketLabel(id)}</p>
              <div className="flex flex-wrap gap-1.5">
                {list.map((p) => {
                  const on = picked?.market === p.market && picked?.pick === p.pick;
                  return (
                    <button key={p.pick} type="button" data-testid={`iddaa-pick-${m.code}-${p.market}-${p.pick}`} onClick={() => onPick(p)} aria-pressed={on}
                      className={`min-h-9 px-3 py-1.5 rounded-lg border text-left text-xs transition-colors ${on ? "bg-amber-500 border-amber-500 text-ink" : "border-slate-700 bg-slate-900/70 text-slate-300 hover:border-amber-500"}`}>
                      {p.pick} <b className="ml-1 font-mono">{fmtOdd(p.odd)}</b>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      ) : <p className="text-xs text-slate-500 mt-3">Oran girilmemiş; kupona eklemek için maçı düzenleyip oran yazın.</p>}
    </article>
  );
};

const IddaaPage = ({ onResults }) => {
  const { guard } = useCoupon();
  const { user, authReady, matches, coupons, loading, send } = useIddaa();
  const [picks, setPicks] = useState(readPicks);
  const [editing, setEditing] = useState(null);
  const [needAuth, setNeedAuth] = useState(false);
  const [name, setName] = useState("");
  const [stake, setStake] = useState("");
  const [saving, setSaving] = useState(false);
  const formRef = useRef(null);
  const authRef = useRef(null);

  useEffect(() => { localStorage.setItem(PICKS_KEY, JSON.stringify(picks)); }, [picks]);
  useEffect(() => { if (needAuth) authRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }); }, [needAuth]);

  const open = matches.filter((m) => !m.result);
  const doneCount = matches.length - open.length;
  // Silinen, sonuçlanan ya da oranı kaldırılan seçimler kendiliğinden düşer
  const selected = useMemo(() => matches.filter((m) => !m.result).flatMap((m) => {
    const s = picks[m.id];
    const p = s && m.predictions.find((x) => x.market === s.market && x.pick === s.pick);
    return p ? [{ m, p }] : [];
  }), [matches, picks]);
  const total = selected.reduce((t, { p }) => t * p.odd, 1);
  const amount = parseDecimal(stake);

  const toggle = (m, p) => {
    const cur = picks[m.id];
    const same = cur?.market === p.market && cur?.pick === p.pick;
    const inCoupon = selected.some((s) => s.m.id === m.id);
    if (!same && !inCoupon && selected.length >= MAX_SELECTIONS) { toast.warning(`Bir kupona en fazla ${MAX_SELECTIONS} maç eklenebilir`); return; }
    setPicks((all) => {
      const { [m.id]: _, ...rest } = all;
      return same ? rest : { ...rest, [m.id]: { market: p.market, pick: p.pick } };
    });
  };

  const saveMatch = async (body) => {
    if (!user) { setNeedAuth(true); return false; }
    const ok = editing
      ? await send("put", `/matches/${editing.id}`, body, { ok: "Maç güncellendi", error: "Maç güncellenemedi" })
      : await send("post", "/matches", body, { ok: "Maç kaydedildi", error: "Maç kaydedilemedi" });
    if (ok) setEditing(null);
    return !!ok;
  };

  const removeMatch = async (m) => {
    if (!(await confirmAction({ title: `${m.home} - ${m.away} silinsin mi?`, message: "Maç ve girilen oranlar silinir.", confirmText: "Maçı Sil" }))) return;
    const ok = await send("delete", `/matches/${m.id}`, undefined, { ok: "Maç silindi", error: "Maç silinemedi" });
    if (ok && editing?.id === m.id) setEditing(null);
  };

  const saveCoupon = async (e) => {
    e.preventDefault();
    if (stake.trim() && !(amount > 0)) { toast.error("Geçerli bir tutar girin ya da boş bırakın"); return; }
    setSaving(true);
    const ok = await send("post", "/coupons", {
      name: name.trim() || null, stake: amount || null,
      selections: selected.map(({ m, p }) => ({ match_id: m.id, market: p.market, pick: p.pick })),
    }, { ok: "Kupon oluşturuldu", error: "Kupon oluşturulamadı" });
    setSaving(false);
    if (ok) { setPicks({}); setName(""); setStake(""); }
  };

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-28 space-y-6" data-testid="iddaa-page">
      <PageTitle title="Maçlar &" accent="Tahminler" desc="Maçları resmî kodları ve oranlarıyla girin, tahminlerinizi seçip kupon oluşturun, kuponu bağlantı ya da görsel olarak paylaşın." />

      <BlockNotice />
      {authReady && !user && (
        <div ref={authRef}>
          <Panel testId="iddaa-auth" title="Kaydetmek için giriş yapın" desc="Maç kaydetme ve kupon oluşturma kayıtlı kullanıcılara açıktır. Formu şimdi doldurabilirsiniz; giriş yapınca yazdıklarınız kaybolmaz." icon={Save}>
            <div className="max-w-sm"><AuthForm purpose="Maçlarınızı ve kuponlarınızı kaydetmek için" onDone={() => setNeedAuth(false)} /></div>
          </Panel>
        </div>
      )}

      <div ref={formRef} className="scroll-mt-20">
        <Panel testId="iddaa-form-panel" title={editing ? "Maçı Düzenle" : "Maç Ekle"} desc={editing ? "Oran değişikliği daha önce oluşturduğunuz kuponları etkilemez." : undefined} icon={CalendarPlus}>
          {!editing && <ExcelImport user={user} send={send} onNeedAuth={() => setNeedAuth(true)} />}
          <MatchForm key={editing?.id || "new"} match={editing} onSubmit={saveMatch} onCancel={editing ? () => setEditing(null) : null} />
        </Panel>
      </div>

      {user && (
        <div className="grid lg:grid-cols-[minmax(0,1fr)_340px] gap-6 items-start">
          <Panel testId="iddaa-matches" title="Maçlar" desc="Kupona eklemek için bir orana dokunun; her maçtan bir tahmin seçilir." icon={ListChecks}>
            {loading && !matches.length ? <Loader2 className="h-6 w-6 animate-spin text-amber-400 mx-auto" /> : open.length ? (
              <div className="space-y-3">
                {open.map((m) => (
                  <MatchCard key={m.id} m={m} picked={selected.find((s) => s.m.id === m.id)?.p} onPick={(p) => toggle(m, p)} onDelete={() => removeMatch(m)}
                    onEdit={() => { setEditing(m); formRef.current?.scrollIntoView({ behavior: "smooth" }); }} />
                ))}
              </div>
            ) : <p data-testid="iddaa-matches-empty" className="text-sm text-slate-500 text-center py-6">Sonucu beklenen maç yok. Yukarıdan maç ekleyin.</p>}
            {doneCount > 0 && <button type="button" onClick={onResults} className="mt-4 text-sm text-amber-400 hover:text-amber-300">Sonucu girilmiş {doneCount} maç Maç Sonuçları sayfasında →</button>}
          </Panel>

          <div className="lg:sticky lg:top-20">
            <Panel testId="iddaa-builder" title="Kupon" icon={Ticket}>
              {selected.length ? (
                <form onSubmit={saveCoupon} className="space-y-4">
                  <ul className="space-y-2">
                    {selected.map(({ m, p }) => (
                      <li key={m.id} className="flex items-start gap-2 rounded-lg border border-slate-800 bg-slate-950/40 p-2.5">
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-slate-200 break-words">{m.home} - {m.away}</p>
                          <p className="text-[11px] text-slate-400 mt-0.5 break-words">{marketLabel(p.market)}: <b className="text-amber-300">{p.pick}</b></p>
                        </div>
                        <b className="font-mono text-sm text-slate-100">{fmtOdd(p.odd)}</b>
                        <button type="button" onClick={() => toggle(m, p)} aria-label="Kupondan çıkar" className="text-slate-500 hover:text-rose-300"><X className="h-4 w-4" /></button>
                      </li>
                    ))}
                  </ul>
                  <div className="flex items-end justify-between gap-3">
                    <div><Label>{selected.length} maç · toplam oran</Label><p data-testid="iddaa-total-odd" className="font-mono text-2xl font-bold text-slate-50 break-all">{fmtOdd(total)}</p></div>
                    <button type="button" onClick={() => setPicks({})} className="text-xs text-slate-400 hover:text-rose-300">Temizle</button>
                  </div>
                  <input data-testid="iddaa-coupon-name" className="field w-full" aria-label="Kupon adı" placeholder="Kupon adı (isteğe bağlı)" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
                  <input data-testid="iddaa-coupon-stake" className="field w-full" aria-label="Tutar" placeholder="Tutar, TL (isteğe bağlı)" inputMode="decimal" value={stake} onChange={(e) => setStake(e.target.value)} />
                  {amount > 0 && <p className="text-sm text-slate-400">Olası kazanç: <b className="font-mono text-slate-100">{fmtMoney(total * amount)}</b></p>}
                  <button type="submit" data-testid="iddaa-coupon-create" disabled={saving || !!guard?.create_block} className="btn btn-primary w-full justify-center">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Ticket className="h-4 w-4" />}Kupon Oluştur</button>
                </form>
              ) : <p data-testid="iddaa-builder-empty" className="text-sm text-slate-500">Maç listesinden oranlara dokunarak tahminlerinizi seçin.</p>}
            </Panel>
          </div>
        </div>
      )}

      {user && (
        <Panel testId="iddaa-coupons" title="Kuponlarım" desc="Paylaşım bağlantısını alan herkes kuponu görebilir, değiştiremez." icon={Ticket}>
          {coupons.length ? <div className="grid lg:grid-cols-2 gap-3 items-start">{coupons.map((c) => <CouponCard key={c.id} coupon={c} send={send} />)}</div>
            : <p className="text-sm text-slate-500 text-center py-6">Henüz kupon oluşturmadınız.</p>}
        </Panel>
      )}
    </main>
  );
};

export default IddaaPage;
