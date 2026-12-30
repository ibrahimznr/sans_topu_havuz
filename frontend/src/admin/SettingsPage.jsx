import { useEffect, useState } from "react";
import { FileText, History, Loader2, Settings } from "lucide-react";
import { toast } from "sonner";
import { Panel } from "@/components/Panel";
import { confirmAction } from "@/components/ConfirmBar";
import RichText from "@/components/site/RichText";
import { errorText } from "@/lib/api";
import { legalUrl } from "@/lib/site";
import { adminApi, useLoad, when } from "@/admin/lib";
import { Badge, Check, Field, Loading } from "@/admin/parts";

const gap = (t) => `[DOLDURULACAK: ${t}]`;
// Yalnızca başlık iskeleti: hukuki içeriği site sahibi yazar. Doldurulmamış alan varken yayınlanamaz.
const OUTLINES = {
  aydinlatma: ["Veri sorumlusu", "İşlenen kişisel veriler", "İşleme amaçları", "Hukuki sebepler ve toplama yöntemi", "Aktarım", "Saklama süreleri", "İlgili kişinin hakları ve başvuru yolu"],
  sozlesme: ["Taraflar", "Konu ve hizmetin kapsamı", "Üyelik koşulları ve yaş sınırı", "Kullanıcının yükümlülükleri", "Sorumluluğun sınırları", "Üyeliğin sona ermesi", "Değişiklikler", "Uygulanacak hukuk ve yetkili mahkeme"],
  gizlilik: ["Toplanan bilgiler", "Çerezler ve tarayıcıda saklanan veriler", "Ziyaret kayıtları", "Saklama süreleri", "İletişim"],
};
const outline = (kind) => OUTLINES[kind].map((h) => `## ${h}\n${gap(h.toLocaleLowerCase("tr"))}`).join("\n\n");

const SiteSettings = () => {
  const { data, failed, reload } = useLoad("/settings");
  const [d, setD] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (data) setD(data); }, [data]);
  if (!d) return <Panel title="Site ayarları"><Loading failed={failed} onRetry={reload} /></Panel>;
  const set = (upd) => setD((x) => ({ ...x, ...upd }));
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try { setD((await adminApi.put("/settings", d)).data); toast.success("Ayarlar kaydedildi"); } catch (err) { toast.error(errorText(err, "Ayarlar kaydedilemedi")); } finally { setBusy(false); }
  };
  return (
    <Panel title="Site ayarları" icon={Settings} testId="site-settings">
      <form onSubmit={save} className="space-y-5">
        <div className="grid md:grid-cols-2 gap-4">
          <Field label="Duyuru şeridi" hint="Tüm sayfaların üstünde görünür; boşsa gizlenir"><input className="field w-full" data-testid="settings-announcement" maxLength={200} value={d.announcement || ""} onChange={(e) => set({ announcement: e.target.value })} /></Field>
          <Field label="İletişim e-postası" hint="Sitenin altında herkese görünür; boşsa gizlenir"><input className="field w-full" type="email" maxLength={254} value={d.contact_email || ""} onChange={(e) => set({ contact_email: e.target.value })} /></Field>
          <Field label="Şans Topu kolon ücreti (TL)" hint="Kupon karnesindeki toplam maliyet bununla hesaplanır"><input className="field w-full" data-testid="settings-column-price" type="number" inputMode="decimal" required min="0.01" max="10000" step="0.01" value={d.sanstopu_column_price ?? ""} onChange={(e) => set({ sanstopu_column_price: e.target.value })} /></Field>
        </div>
        <Check label="Yeni üyelik açık" hint="Kapalıyken yeni hesap açılamaz, mevcut üyeler girebilir" checked={d.registration_open} onChange={(v) => set({ registration_open: v })} testId="settings-registration" />
        <Check label="Ziyaretçi hareketlerini kaydet" hint="Kapalıyken Canlı hareketler ve günlük ziyaret dolmaz" checked={d.visitor_tracking} onChange={(v) => set({ visitor_tracking: v })} testId="settings-tracking" />
        <button type="submit" disabled={busy} data-testid="settings-save" className="btn btn-primary">{busy && <Loader2 className="h-4 w-4 animate-spin" />} Kaydet</button>
      </form>
    </Panel>
  );
};

const LegalEditor = ({ doc, onChanged }) => {
  const [title, setTitle] = useState(doc.title);
  const [body, setBody] = useState(doc.body);
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const live = doc.versions[0];
  const run = async (fn, ok, fail) => { setBusy(true); try { await fn(); toast.success(ok); onChanged(); } catch (err) { toast.error(errorText(err, fail)); } finally { setBusy(false); } };
  const publish = async () => {
    const register = doc.kind !== "gizlilik";
    if (!(await confirmAction({ title: `${title} yayınlansın mı?`, message: `Sürüm ${(live?.version || 0) + 1} herkese açılır ve sonradan değiştirilemez; düzeltme yeni sürüm olur.${register ? " Yeni üyeler kayıtta bu metni onaylar." : ""}`, confirmText: "Yayınla", tone: "warning" }))) return;
    run(() => adminApi.post(`/legal/${doc.kind}/publish`, { title, body }), "Metin yayınlandı", "Metin yayınlanamadı");
  };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
        {live ? <><Badge tone="green">Yayında: sürüm {live.version}</Badge><a className="font-semibold text-amber-400" href={legalUrl(doc.kind)} target="_blank" rel="noreferrer">Sitede gör</a><span>{when(live.published_at)}</span></> : <Badge>Yayınlanmadı</Badge>}
        {doc.has_draft && <Badge tone="amber">Kayıtlı taslak var</Badge>}
      </div>
      <Field label="Başlık"><input className="field w-full" data-testid="legal-title" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
      <div>
        <div className="mb-1.5 flex items-center justify-between gap-3">
          <span className="text-xs font-semibold text-slate-400">Metin</span>
          <span className="flex gap-4 text-xs font-semibold text-amber-400">
            {!body.trim() && <button type="button" data-testid="legal-outline" onClick={() => setBody(outline(doc.kind))}>Başlık iskeleti ekle</button>}
            <button type="button" data-testid="legal-preview" onClick={() => setPreview(!preview)}>{preview ? "Düzenle" : "Önizle"}</button>
          </span>
        </div>
        {preview ? <div className="rounded-lg border border-slate-800 p-4 min-h-[18rem]"><RichText text={body} /></div>
          : <textarea aria-label="Metin" data-testid="legal-body" className="field w-full !h-auto py-3 leading-relaxed" rows={16} maxLength={60000} value={body} onChange={(e) => setBody(e.target.value)} />}
        <p className="mt-1 text-[11px] text-slate-500">“## ” başlık, “- ” madde yapar. [DOLDURULACAK …] alanları varken yayınlanamaz.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy || !body.trim()} data-testid="legal-publish" onClick={publish} className="btn btn-primary">Yayınla</button>
        <button type="button" disabled={busy} data-testid="legal-save" onClick={() => run(() => adminApi.put(`/legal/${doc.kind}`, { title, body }), "Taslak kaydedildi", "Taslak kaydedilemedi")} className="btn btn-ghost">Taslağı kaydet</button>
      </div>
      {doc.versions.length > 1 && (
        <details className="text-sm text-slate-300">
          <summary className="cursor-pointer text-xs font-semibold text-slate-400">Eski sürümler ({doc.versions.length - 1})</summary>
          {doc.versions.slice(1).map((v) => <details key={v.version} className="mt-2 rounded-lg border border-slate-800 p-3"><summary className="cursor-pointer">Sürüm {v.version} · {when(v.published_at)}</summary><div className="mt-3"><RichText text={v.body} /></div></details>)}
        </details>
      )}
    </div>
  );
};

const LegalTexts = () => {
  const { data, reload, failed } = useLoad("/legal");
  const [kind, setKind] = useState("aydinlatma");
  const [rev, setRev] = useState(0);
  return (
    <Panel title="Yasal metinler" icon={FileText} desc="Hukuki içeriği yayınlamadan önce bir hukukçuya okutun" testId="legal-texts">
      {!data ? <Loading failed={failed} onRetry={reload} /> : (
        <>
          <div className="mb-5 flex flex-wrap gap-2">{data.map((d) => <button key={d.kind} type="button" data-testid={`legal-tab-${d.kind}`} aria-pressed={kind === d.kind} onClick={() => setKind(d.kind)} className={`rounded-lg px-3 py-2 text-sm font-semibold ${kind === d.kind ? "bg-amber-500 text-ink" : "bg-slate-800/60 text-slate-300"}`}>{d.name}</button>)}</div>
          {data.map((d) => <div key={`${d.kind}-${rev}`} hidden={d.kind !== kind}>{(d.kind === kind) && <LegalEditor doc={d} onChanged={async () => { await reload(); setRev((r) => r + 1); }} />}</div>)}
        </>
      )}
    </Panel>
  );
};

const AdminLog = () => {
  const { data, failed, reload } = useLoad("/log");
  return (
    <Panel title="İşlem kaydı" icon={History} desc="Yöneticilerin son 100 işlemi">
      {!data ? <Loading failed={failed} onRetry={reload} /> : !data.length ? <p className="text-sm text-slate-500">Henüz işlem yok.</p> : (
        <ul className="max-h-80 overflow-y-auto divide-y divide-slate-800">{data.map((l, i) => <li key={i} className="py-2 text-sm text-slate-200 break-words">{l.action}: {l.target}<span className="block text-xs text-slate-500">{l.admin} · {when(l.at)}</span></li>)}</ul>
      )}
    </Panel>
  );
};

const SettingsPage = () => <div className="space-y-6"><SiteSettings /><LegalTexts /><AdminLog /></div>;

export default SettingsPage;
