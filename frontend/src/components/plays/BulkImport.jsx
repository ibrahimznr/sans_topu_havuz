import { memo, useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, ClipboardPaste, Download, FileSpreadsheet, Images, Loader2, Plus, Save, Undo2, X } from "lucide-react";
import { toast } from "sonner";
import { downloadBlob, errorText, playApi } from "@/lib/api";
import { shrink } from "@/lib/image";
import { confirmAction } from "@/components/ConfirmBar";
import { money } from "@/lib/money";
import { PLAY_GAMES, fmtMoment, pendingText } from "@/lib/plays";

const MAX_ROWS = 500, MAX_FILES = 30, MAX_MB = 10, PAGE = 100;
const FIELDS = [
  ["date", "Çekiliş tarihi", "GG.AA.YYYY"], ["game", "Oyun"], ["paid", "Ödenen (TL)", ""], ["coupon_no", "Kupon no", ""],
  ["column_count", "Kolon sayısı", ""], ["won", "İkramiye (TL)", ""], ["columns", "Kolonlar", "İsteğe bağlı"],
];
const LABELS = Object.fromEntries(FIELDS);
const BORDER = { error: "border-rose-500/60", ask: "border-amber-500/60", unsure: "border-amber-500/60" };
let seq = 0;
const EMPTY = { date: "", game: "", game_name: "", paid: "", coupon_no: "", column_count: "", won: "", columns: "", name: "", unsure: [], decision: null };
const toRow = (r = {}) => ({ ...EMPTY, ...r, key: ++seq });
const payload = (rows) => ({ rows: rows.map((r) => Object.fromEntries(Object.keys(EMPTY).map((k) => [k, r[k]]))) });
const attention = (s) => s && s.status !== "ready" && s.status !== "skip";

const Row = memo(({ row, check, no, onEdit, onRemove }) => {
  const errors = check?.errors || {};
  const skip = check?.status === "skip";
  const set = (field) => (e) => onEdit(row.key, { [field]: e.target.value, unsure: row.unsure.filter((f) => f !== field) });
  const look = (f) => `field w-full min-w-0 !px-2 text-sm ${!skip && errors[f] ? "!border-rose-500" : row.unsure.includes(f) ? "!border-amber-500" : ""}`;
  const props = (f) => ({ "aria-label": `${no}. satır, ${LABELS[f]}`, "aria-invalid": !skip && !!errors[f], "data-testid": `bulk-${f}`, className: look(f), value: row[f], onChange: set(f) });
  return (
    <li data-testid="bulk-row" data-status={check?.status || ""} className={`rounded-lg border p-3 ${BORDER[check?.status] || "border-slate-800"} ${skip ? "opacity-70" : ""}`}>
      <p className="mb-2 flex items-center justify-between gap-2 text-xs text-slate-500"><span className="min-w-0 break-words">{no}. {row.source || "Elle eklenen satır"}{row.name ? ` · ${row.name}` : ""}</span>
        <button type="button" data-testid="bulk-remove" onClick={() => onRemove(row.key)} className="p-1 text-slate-500 hover:text-rose-400" title="Satırı çıkar" aria-label={`${no}. satırı çıkar`}><X className="h-4 w-4" /></button></p>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 items-start">
        {FIELDS.map(([f, label, hint]) => (
          <div key={f} className={`min-w-0 ${f === "columns" ? "col-span-full" : ""}`}>
            <span aria-hidden="true" className="block text-xs font-semibold text-slate-400 mb-1">{label}</span>
            {f === "game" ? (
              <>
                <select {...props(f)}><option value="">Seçin</option>{PLAY_GAMES.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}</select>
                {row.game === "diger" && <input aria-label={`${no}. satır, oyunun adı`} data-testid="bulk-game_name" maxLength={40} placeholder="Oyunun adı" className="field w-full min-w-0 !px-2 text-sm mt-1" value={row.game_name} onChange={(e) => onEdit(row.key, { game_name: e.target.value })} />}
              </>
            ) : f === "columns" ? <textarea {...props(f)} rows={Math.min(5, Math.max(1, Math.ceil(row.columns.length / 34)))} placeholder={hint} />
              : <input {...props(f)} placeholder={hint} autoComplete="off" inputMode={f === "paid" || f === "won" ? "decimal" : f === "column_count" ? "numeric" : undefined} />}
          </div>
        ))}
      </div>
      {row.warning && !skip && <p className="mt-2 text-xs text-amber-300">{row.warning}</p>}
      {!skip && Object.entries(errors).map(([f, text]) => <p key={f} data-testid="bulk-error" className="mt-2 text-xs text-rose-300">{LABELS[f]}: {text}</p>)}
      {!skip && row.unsure.length > 0 && (
        <p className="mt-2 text-xs text-amber-300">Kontrol edin: {row.unsure.map((f) => LABELS[f]).join(", ")}. <button type="button" data-testid="bulk-confirm" onClick={() => onEdit(row.key, { unsure: [] })} className="font-semibold underline underline-offset-2">Kontrol ettim, doğru</button></p>
      )}
      {check?.status === "ask" && (
        <div data-testid="bulk-ask" className="mt-2 flex flex-wrap items-center gap-2 text-xs text-amber-300"><span>{check.note} Bu ayrı bir kupon mu?</span>
          <button type="button" data-testid="bulk-ask-add" onClick={() => onEdit(row.key, { decision: "add" })} className="btn btn-ghost !py-1 !px-2.5 text-xs">Evet, ekle</button>
          <button type="button" data-testid="bulk-ask-skip" onClick={() => onEdit(row.key, { decision: "skip" })} className="btn btn-ghost !py-1 !px-2.5 text-xs">Hayır, atla</button></div>
      )}
      {skip && <p data-testid="bulk-skip" className="mt-2 text-xs text-slate-400">Eklenmeyecek. {check.note}{row.decision === "skip" && <> <button type="button" onClick={() => onEdit(row.key, { decision: null })} className="font-semibold text-amber-400">Geri al</button></>}</p>}
      {check?.status === "ready" && <p data-testid="bulk-ready" className="mt-2 text-xs text-slate-400">{check.net == null ? check.state_label : `Kazanç ${money(check.won)} · Net ${money(check.net)}`}</p>}
    </li>
  );
});

const Total = ({ label, value, testId }) => <div className="min-w-0"><dt className="text-xs text-slate-400">{label}</dt><dd data-testid={testId} className="mt-0.5 text-base sm:text-lg font-bold text-slate-100 tabular-nums break-words">{value}</dd></div>;

// Son aktarma bilgisi ve geri alma
export const LastImport = ({ version, onChanged }) => {
  const [last, setLast] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    playApi.get("/import/last").then(({ data }) => live && setLast(data)).catch(() => live && setLast(null));
    return () => { live = false; };
  }, [version]);
  if (!last) return null;
  const undo = async () => {
    if (!(await confirmAction({ title: "Son aktarma geri alınsın mı?", message: `Bu aktarmayla eklenen ${last.records} kayıt (${money(last.spent)}) günlükten silinir. Diğer kayıtlara dokunulmaz.`, confirmText: "Geri Al" }))) return;
    setBusy(true);
    try {
      const { data } = await playApi.delete(`/import/${last.id}`);
      toast.success(`${data.deleted} kayıt geri alındı`);
    } catch (e) {
      toast.error(errorText(e, "Aktarma geri alınamadı"));
    } finally {
      setBusy(false);
      onChanged();
    }
  };
  return (
    <div data-testid="bulk-last" className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 px-3 py-2 text-xs text-slate-400">
      <span>Son aktarma: {fmtMoment(last.at)} · {last.records} kayıt · {money(last.spent)}</span>
      <button type="button" data-testid="bulk-undo" onClick={undo} disabled={busy} className="btn btn-ghost !py-1.5 !px-3 text-xs">{busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Undo2 className="h-3.5 w-3.5" />} Son Aktarmayı Geri Al</button>
    </div>
  );
};

// Kaynak (dosya, yapıştırma, kupon görselleri) → düzenlenebilir önizleme → kayıt. Satırları her değişiklikte sunucu denetler.
const BulkImport = ({ onSaved, onClose }) => {
  const [rows, setRows] = useState([]);
  const [check, setCheck] = useState(null); // { rows: { satır anahtarı: durum }, totals, of: denetlenen satırlar }
  const [failed, setFailed] = useState(null);
  const [busy, setBusy] = useState(null);
  const [paste, setPaste] = useState(null); // null: kapalı
  const [notes, setNotes] = useState([]);
  const [only, setOnly] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const alive = useRef(true);
  const count = useRef(0);
  const tableInput = useRef(null);
  const couponInput = useRef(null);
  count.current = rows.length;

  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    if (!rows.length) { setCheck(null); return undefined; }
    let live = true;
    const t = setTimeout(async () => {
      try {
        const { data } = await playApi.post("/import/check", payload(rows));
        if (live) { setFailed(null); setCheck({ rows: Object.fromEntries(data.rows.map((s, i) => [rows[i].key, s])), totals: data.totals, of: rows }); }
      } catch (e) {
        if (live) setFailed(errorText(e, "Satırlar kontrol edilemedi"));
      }
    }, 350);
    return () => { live = false; clearTimeout(t); };
  }, [rows]);

  const add = (list, source = "") => {
    const free = MAX_ROWS - count.current;
    if (list.length > free) { toast.error(`Bir seferde en fazla ${MAX_ROWS} satır aktarılabilir`); return false; }
    count.current += list.length;
    setRows((old) => [...old, ...list.map((r) => toRow({ ...r, source: [source, r.source].filter(Boolean).join(", ") }))]);
    return true;
  };
  const read = async (request, source) => {
    setBusy("Tablo okunuyor");
    try {
      const { data } = await request();
      if (!alive.current) return;
      if (add(data.rows, source)) { setNotes(data.notes); setPaste(null); }
    } catch (e) {
      if (alive.current) toast.error(errorText(e, "Tablo okunamadı"));
    } finally {
      if (alive.current) setBusy(null);
    }
  };
  const pickTable = (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    const body = new FormData();
    body.append("file", file, file.name);
    read(() => playApi.post("/import/file", body), file.name);
  };
  const pickCoupons = async (e) => {
    const files = [...e.target.files];
    e.target.value = "";
    if (!files.length) return;
    if (files.length > MAX_FILES) { toast.error(`Bir seferde en fazla ${MAX_FILES} kupon dosyası seçilebilir`); return; }
    const bad = [];
    for (let i = 0; i < files.length && alive.current; i += 1) {
      setBusy(`Kupon taranıyor: ${i + 1} / ${files.length}`);
      try {
        const file = await shrink(files[i]);
        if (file.size > MAX_MB * 1024 * 1024) throw new Error("size");
        const body = new FormData();
        body.append("file", file, files[i].name);
        const { data } = await playApi.post("/import/scan", body);
        if (alive.current) add([data], files[i].name);
      } catch (err) {
        bad.push(`${files[i].name}: ${err.message === "size" ? `Dosya en fazla ${MAX_MB} MB olabilir.` : errorText(err, "Taranamadı.")}`);
      }
    }
    if (alive.current) { setNotes(bad); setBusy(null); }
  };
  const template = async () => {
    try {
      const { data } = await playApi.get("/import/template", { responseType: "blob" });
      downloadBlob(data, "harcama_sablonu.xlsx");
    } catch {
      toast.error("Şablon indirilemedi");
    }
  };
  const edit = useCallback((key, change) => setRows((l) => l.map((r) => (r.key === key ? { ...r, ...change } : r))), []);
  const remove = useCallback((key) => setRows((l) => l.filter((r) => r.key !== key)), []);

  const stale = check?.of !== rows;
  const statuses = rows.map((r) => check?.rows[r.key]);
  const n = (s) => statuses.filter((x) => x?.status === s).length;
  const ready = n("ready"), waiting = statuses.filter(attention).length;
  const totals = rows.length ? check?.totals : null;
  const pending = pendingText(totals);
  const list = rows.map((r, i) => ({ r, no: i + 1, s: statuses[i] })).filter((x) => !only || attention(x.s));

  const save = async () => {
    setBusy("Kaydediliyor");
    try {
      const { data } = await playApi.post("/import", payload(rows));
      const left = rows.filter((_, i) => !["added", "skip"].includes(data.statuses[i]));
      toast.success([`${data.added} kayıt eklendi`, data.skipped && `${data.skipped} satır atlandı`, left.length && `${left.length} satır düzeltilmeyi bekliyor`].filter(Boolean).join(", "));
      onSaved();
      if (!alive.current) return;
      setNotes([]);
      if (left.length) setRows(left); else onClose();
    } catch (e) {
      toast.error(errorText(e, "Kayıtlar eklenemedi"));
    } finally {
      if (alive.current) setBusy(null);
    }
  };
  const close = async () => {
    if (rows.length && !(await confirmAction({ title: "Önizleme kapatılsın mı?", message: `Kaydedilmemiş ${rows.length} satır silinir.`, confirmText: "Kapat", tone: "warning" }))) return;
    onClose();
  };

  return (
    <section data-testid="bulk-import" className="mb-6 rounded-xl border border-slate-700 bg-slate-950/40 p-3 sm:p-4 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div><h3 className="font-semibold text-slate-100">Toplu İçe Aktar</h3><p className="text-xs text-slate-400 mt-1">Zorunlu: çekiliş tarihi, oyun ve ödenen tutar. Kaydetmeden önce satırları düzeltebilirsiniz.</p></div>
        <button type="button" data-testid="bulk-close" onClick={close} disabled={!!busy} className="p-1.5 text-slate-400 hover:text-slate-100" aria-label="Toplu içe aktarmayı kapat"><X className="h-4 w-4" /></button>
      </div>
      <div className="grid sm:flex sm:flex-wrap gap-2">
        <button type="button" onClick={() => tableInput.current.click()} disabled={!!busy} className="btn btn-ghost justify-center"><FileSpreadsheet className="h-4 w-4" /> CSV ya da Excel Yükle</button>
        <button type="button" onClick={() => couponInput.current.click()} disabled={!!busy} className="btn btn-ghost justify-center"><Images className="h-4 w-4" /> PDF ya da Görsel Yükle</button>
        <button type="button" data-testid="bulk-paste-open" onClick={() => setPaste((p) => (p === null ? "" : null))} aria-expanded={paste !== null} disabled={!!busy} className="btn btn-ghost justify-center"><ClipboardPaste className="h-4 w-4" /> Tablo Yapıştır</button>
        <button type="button" data-testid="bulk-template" onClick={template} className="btn btn-ghost justify-center"><Download className="h-4 w-4" /> Şablonu İndir</button>
      </div>
      <input ref={tableInput} type="file" data-testid="bulk-table-input" accept=".csv,.txt,.tsv,.xlsx,text/csv" onChange={pickTable} className="hidden" />
      <input ref={couponInput} type="file" multiple data-testid="bulk-coupon-input" accept="application/pdf,image/png,image/jpeg,image/webp" onChange={pickCoupons} className="hidden" />
      {paste !== null && (
        <div className="space-y-2">
          <textarea data-testid="bulk-paste" aria-label="Yapıştırılacak tablo" rows={6} className="field w-full font-mono text-xs" value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={"Çekiliş tarihi;Oyun;Ödenen tutar;Kupon no\n30.12.2026;Şans Topu;1.250,50;A-1001"} />
          <button type="button" data-testid="bulk-paste-read" onClick={() => read(() => playApi.post("/import/text", { text: paste }), "Yapıştırılan tablo")} disabled={!!busy || !paste.trim()} className="btn btn-primary">Tabloyu Oku</button>
        </div>
      )}
      {busy && <p role="status" data-testid="bulk-busy" className="flex items-center gap-2 text-sm text-slate-300"><Loader2 className="h-4 w-4 animate-spin text-amber-400" /> {busy}</p>}
      {notes.length > 0 && <ul data-testid="bulk-notes" className="space-y-1 text-xs text-amber-300">{notes.map((t) => <li key={t} className="break-words">{t}</li>)}</ul>}
      {rows.length > 0 && (
        <>
          <dl className="grid grid-cols-3 gap-3 border-y border-slate-800 py-3">
            <Total testId="bulk-spent" label="Toplam harcama" value={totals ? money(totals.spent) : "..."} />
            <Total testId="bulk-won" label="Kazanç" value={totals ? (totals.pending && !totals.won ? "Belli değil" : money(totals.won)) : "..."} />
            <Total testId="bulk-net" label={pending ? "Net (kesin değil)" : "Net sonuç"} value={totals ? money(totals.net) : "..."} />
          </dl>
          <p className="text-xs text-slate-400">Toplamlar yalnızca eklenecek {ready} satırı kapsar.{pending ? ` ${pending}` : ""}</p>
          {failed && <p className="text-xs text-rose-300">{failed}</p>}
          {waiting > 0 && (
            <div data-testid="bulk-attention" className="flex flex-wrap items-center justify-between gap-2 text-sm text-amber-300">
              <span className="flex items-start gap-2"><AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" /> {[n("error") && `${n("error")} satırda hata var`, n("unsure") && `${n("unsure")} satır kontrol bekliyor`, n("ask") && `${n("ask")} satır tekrar olabilir`].filter(Boolean).join(", ")}. Bunlar eklenmez.</span>
              <label className="flex items-center gap-2 text-xs text-slate-300"><input type="checkbox" data-testid="bulk-only" checked={only} onChange={(e) => setOnly(e.target.checked)} /> Yalnızca bunları göster</label>
            </div>
          )}
          <ul className="space-y-2">{list.slice(0, shown).map(({ r, no, s }) => <Row key={r.key} row={r} no={no} check={s} onEdit={edit} onRemove={remove} />)}</ul>
          {list.length > shown && <button type="button" onClick={() => setShown((x) => x + PAGE)} className="btn btn-ghost">Daha fazla göster ({list.length - shown})</button>}
        </>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" data-testid="bulk-add-row" onClick={() => add([{}])} disabled={!!busy} className="inline-flex items-center gap-1 text-xs font-semibold text-amber-400"><Plus className="h-3.5 w-3.5" /> Satır ekle</button>
        {rows.length > 0 && <button type="button" data-testid="bulk-save" onClick={save} disabled={!!busy || stale || !ready} className="btn btn-primary">{stale && !failed ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} {ready} Kaydı Ekle</button>}
      </div>
    </section>
  );
};

export default BulkImport;
