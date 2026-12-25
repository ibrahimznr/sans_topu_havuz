import { useRef, useState } from "react";
import { ImagePlus, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { errorText } from "@/lib/api";
import { THEMES, mediaUrl } from "@/lib/site";
import { PAGES, adminApi, fromLocal, toLocal } from "@/admin/lib";

export const Field = ({ label, hint, children }) => (
  <label className="block min-w-0">
    <span className="block text-xs font-semibold text-slate-400 mb-1.5">{label}</span>
    {children}
    {hint && <span className="block text-[11px] text-slate-500 mt-1">{hint}</span>}
  </label>
);

export const Check = ({ label, hint, checked, onChange, testId }) => (
  <label className="flex items-start gap-3 text-sm text-slate-200 cursor-pointer">
    <input type="checkbox" data-testid={testId} checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-amber-500" />
    <span>{label}{hint && <span className="block text-xs text-slate-500 mt-0.5">{hint}</span>}</span>
  </label>
);

const TONE = {
  green: "text-emerald-300 bg-emerald-500/10 border-emerald-500/30", amber: "text-amber-300 bg-amber-500/10 border-amber-500/30",
  red: "text-rose-300 bg-rose-500/10 border-rose-500/30", gray: "text-slate-400 bg-slate-800/50 border-slate-700",
};
export const Badge = ({ tone = "gray", children, testId }) => <span data-testid={testId} className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${TONE[tone]}`}>{children}</span>;
export const STATES = { live: ["Yayında", "green"], planned: ["Planlandı", "amber"], ended: ["Süresi doldu", "gray"], off: ["Kapalı", "gray"] };

export const Loading = ({ failed, onRetry }) => (failed
  ? <p className="py-10 text-center text-sm text-slate-400">Bilgiler yüklenemedi. <button type="button" onClick={() => onRetry()} className="font-semibold text-amber-400">Tekrar dene</button></p>
  : <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-amber-400" /></div>);

export const ImageField = ({ value, onChange, hint }) => {
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const pick = async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    const body = new FormData();
    body.append("file", file);
    setBusy(true);
    try { onChange((await adminApi.post("/media", body)).data.id); }
    catch (err) { toast.error(errorText(err, "Görsel yüklenemedi")); }
    finally { setBusy(false); }
  };
  return (
    <div>
      <span className="block text-xs font-semibold text-slate-400 mb-1.5">Görsel (isteğe bağlı)</span>
      <div className="flex items-center gap-3">
        {value && <img src={mediaUrl(value)} alt="Seçilen görsel" className="h-14 w-14 rounded-lg object-cover border border-slate-700" />}
        <button type="button" disabled={busy} onClick={() => input.current.click()} className="btn btn-ghost">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />} {value ? "Değiştir" : "Görsel yükle"}</button>
        {value && <button type="button" onClick={() => onChange(null)} className="p-2 text-slate-400 hover:text-rose-400" aria-label="Görseli kaldır"><X className="h-4 w-4" /></button>}
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" onChange={pick} className="hidden" data-testid="image-input" />
      </div>
      <p className="text-[11px] text-slate-500 mt-1">{hint} JPG, PNG ya da WebP; en fazla 8 MB.</p>
    </div>
  );
};

export const ThemeField = ({ value, onChange }) => (
  <div>
    <span className="block text-xs font-semibold text-slate-400 mb-1.5">Zemin rengi</span>
    <div className="flex gap-2">
      {Object.entries(THEMES).map(([k, t]) => (
        <button key={k} type="button" onClick={() => onChange(k)} aria-label={t.label} title={t.label} aria-pressed={value === k}
          className={`h-8 w-8 rounded-full ${value === k ? "ring-2 ring-amber-400 ring-offset-2 ring-offset-dock" : ""}`} style={{ background: t.bg }} />
      ))}
    </div>
  </div>
);

// Bağlantı: yok / site sayfası / dış adres
export const LinkField = ({ link, label, onChange }) => {
  const type = !link ? "none" : link.startsWith("tab:") ? link : "url";
  return (
    <div className="grid sm:grid-cols-2 gap-3">
      <Field label="Düğme nereye gitsin?">
        <select className="field w-full" value={type} data-testid="link-select" onChange={(e) => onChange({ link: e.target.value === "none" ? null : e.target.value === "url" ? "https://" : e.target.value })}>
          <option value="none">Düğme yok</option>
          {PAGES.map((p) => <option key={p.id} value={`tab:${p.id}`}>{p.label}</option>)}
          <option value="url">Başka bir site…</option>
        </select>
      </Field>
      {link && <Field label="Düğme yazısı"><input className="field w-full" maxLength={30} placeholder="İncele" value={label || ""} onChange={(e) => onChange({ link_label: e.target.value || null })} /></Field>}
      {type === "url" && <div className="sm:col-span-2"><Field label="Adres"><input className="field w-full" type="url" required maxLength={500} value={link} onChange={(e) => onChange({ link: e.target.value || "https://" })} /></Field></div>}
    </div>
  );
};

export const ScheduleFields = ({ value, onChange }) => (
  <div className="space-y-3">
    <div className="grid sm:grid-cols-2 gap-3">
      <Field label="Başlangıç" hint="Boşsa hemen başlar"><input type="datetime-local" className="field w-full" value={toLocal(value.starts_at)} onChange={(e) => onChange({ starts_at: fromLocal(e.target.value) })} /></Field>
      <Field label="Bitiş" hint="Boşsa siz kapatana kadar sürer"><input type="datetime-local" className="field w-full" value={toLocal(value.ends_at)} onChange={(e) => onChange({ ends_at: fromLocal(e.target.value) })} /></Field>
      <Field label="Sıra" hint="Küçük sayı önce görünür"><input type="number" min={0} max={999} className="field w-full" value={value.order} onChange={(e) => onChange({ order: Math.min(999, Math.max(0, Math.trunc(Number(e.target.value)) || 0)) })} /></Field>
    </div>
    <Check label="Yayında" hint="Kapatırsanız kayıt durur ama sitede görünmez" checked={value.active} onChange={(active) => onChange({ active })} testId="content-active" />
  </div>
);
