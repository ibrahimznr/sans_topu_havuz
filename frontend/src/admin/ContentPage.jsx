import { useState } from "react";
import { ArrowDown, ArrowUp, CircleDashed, Image as ImageIcon, Loader2, Megaphone, Pencil, Plus, Trash2, Users } from "lucide-react";
import { toast } from "sonner";
import { Panel } from "@/components/Panel";
import { confirmAction } from "@/components/ConfirmBar";
import { errorText } from "@/lib/api";
import { BannerCard } from "@/components/site/Banners";
import { StorySlide } from "@/components/site/Stories";
import { THEMES, mediaUrl } from "@/lib/site";
import { adminApi, useLoad, when } from "@/admin/lib";
import { Badge, Check, Field, ImageField, LinkField, Loading, STATES, ScheduleFields, ThemeField } from "@/admin/parts";

const LINKED = { image_id: null, theme: "amber", link: null, link_label: null };
const SCHEDULE = { active: true, order: 0, starts_at: null, ends_at: null };
const SLIDE = { ...LINKED, heading: null, text: null, position: "bottom", seconds: 6 };
const KINDS = {
  banners: { title: "Bannerlar", one: "banner", icon: ImageIcon, desc: "Dashboard'un üstünde sırayla dönen duyurular", empty: { ...LINKED, ...SCHEDULE, title: "", text: null } },
  stories: { title: "Hikâyeler", one: "hikâye", icon: CircleDashed, desc: "Dashboard'un üstünde yuvarlak simgeler; dokununca tam ekran açılır", empty: { ...SCHEDULE, title: "", slides: [SLIDE] } },
  campaigns: { title: "Kampanyalar", one: "kampanya", icon: Megaphone, desc: "Süreli duyurular; isterseniz üyelerin katılımını toplar", empty: { ...LINKED, ...SCHEDULE, title: "", summary: null, body: null, joinable: false } },
};
// Sunucuya yalnızca formdaki alanlar gider (id, sayaçlar vb. değil)
const pick = (kind, d) => Object.fromEntries(Object.keys(KINDS[kind].empty).map((k) => [k, d[k] ?? KINDS[kind].empty[k]]));

const SlideEditor = ({ slides, at, setAt, onChange }) => {
  const s = slides[at];
  const set = (upd) => onChange(slides.map((x, i) => (i === at ? { ...x, ...upd } : x)));
  const move = (d) => { const l = [...slides]; [l[at], l[at + d]] = [l[at + d], l[at]]; onChange(l); setAt(at + d); };
  return (
    <div className="space-y-4 rounded-xl border border-slate-800 p-4">
      <div className="flex flex-wrap items-center gap-2">
        {slides.map((x, i) => <button key={i} type="button" onClick={() => setAt(i)} aria-label={`Sayfa ${i + 1}`} aria-pressed={i === at} className={`h-9 w-9 rounded-lg text-sm font-semibold ${i === at ? "bg-amber-500 text-ink" : "bg-slate-800 text-slate-300"}`}>{i + 1}</button>)}
        {slides.length < 10 && <button type="button" data-testid="slide-add" onClick={() => { onChange([...slides, SLIDE]); setAt(slides.length); }} className="btn btn-ghost"><Plus className="h-4 w-4" /> Sayfa</button>}
        <span className="ml-auto flex gap-1">
          <button type="button" disabled={at === 0} onClick={() => move(-1)} className="p-2 text-slate-400 disabled:opacity-30" aria-label="Sayfayı öne al"><ArrowUp className="h-4 w-4" /></button>
          <button type="button" disabled={at === slides.length - 1} onClick={() => move(1)} className="p-2 text-slate-400 disabled:opacity-30" aria-label="Sayfayı arkaya al"><ArrowDown className="h-4 w-4" /></button>
          <button type="button" disabled={slides.length === 1} onClick={() => { onChange(slides.filter((_, i) => i !== at)); setAt(Math.max(0, at - 1)); }} className="p-2 text-slate-400 hover:text-rose-400 disabled:opacity-30" aria-label="Sayfayı sil"><Trash2 className="h-4 w-4" /></button>
        </span>
      </div>
      <ImageField value={s.image_id} onChange={(image_id) => set({ image_id })} hint="Dikey (9:16) görsel en iyi görünür." />
      <Field label="Başlık"><input className="field w-full" data-testid="slide-heading" maxLength={80} value={s.heading || ""} onChange={(e) => set({ heading: e.target.value || null })} /></Field>
      <Field label="Metin"><textarea className="field w-full !h-auto py-2" rows={3} maxLength={280} value={s.text || ""} onChange={(e) => set({ text: e.target.value || null })} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Yazının yeri"><select className="field w-full" value={s.position} onChange={(e) => set({ position: e.target.value })}><option value="top">Üst</option><option value="center">Orta</option><option value="bottom">Alt</option></select></Field>
        <Field label="Süre"><select className="field w-full" value={s.seconds} onChange={(e) => set({ seconds: Number(e.target.value) })}>{[...new Set([3, 5, 6, 8, 10, 15, 20, s.seconds])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n} saniye</option>)}</select></Field>
      </div>
      <ThemeField value={s.theme} onChange={(theme) => set({ theme })} />
      <LinkField link={s.link} label={s.link_label} onChange={set} />
    </div>
  );
};

const Editor = ({ kind, item, onDone }) => {
  const k = KINDS[kind];
  const [d, setD] = useState(() => pick(kind, item || k.empty));
  const [at, setAt] = useState(0);
  const [busy, setBusy] = useState(false);
  const set = (upd) => setD((x) => ({ ...x, ...upd }));
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (item) await adminApi.put(`/content/${kind}/${item.id}`, d); else await adminApi.post(`/content/${kind}`, d);
      toast.success("Kaydedildi");
      onDone(true);
    } catch (err) { toast.error(errorText(err, "Kaydedilemedi")); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={save} className="grid lg:grid-cols-[minmax(0,1fr)_20rem] gap-6 items-start" data-testid="content-editor">
      <Panel title={`${item ? "Düzenle" : "Yeni"}: ${k.one}`}>
        <div className="space-y-4">
          <Field label={kind === "stories" ? "Hikâye adı" : "Başlık"} hint={kind === "stories" ? "Yuvarlak simgenin altında görünür, en fazla 24 karakter" : undefined}>
            <input className="field w-full" data-testid="content-title" required maxLength={{ banners: 80, stories: 24, campaigns: 100 }[kind]} value={d.title} onChange={(e) => set({ title: e.target.value })} />
          </Field>
          {kind === "banners" && <Field label="Kısa metin"><textarea className="field w-full !h-auto py-2" rows={2} maxLength={200} value={d.text || ""} onChange={(e) => set({ text: e.target.value || null })} /></Field>}
          {kind === "campaigns" && (
            <>
              <Field label="Özet"><textarea className="field w-full !h-auto py-2" rows={2} maxLength={200} value={d.summary || ""} onChange={(e) => set({ summary: e.target.value || null })} /></Field>
              <Field label="Detaylar ve koşullar" hint="“## ” başlık, “- ” madde yapar"><textarea className="field w-full !h-auto py-2" rows={6} maxLength={5000} value={d.body || ""} onChange={(e) => set({ body: e.target.value || null })} /></Field>
              <Check label="Üyeler katılabilsin" hint="Kampanyada “Katıl” düğmesi çıkar; katılanları burada görürsünüz" checked={d.joinable} onChange={(joinable) => set({ joinable })} testId="campaign-joinable" />
            </>
          )}
          {kind === "stories" ? <SlideEditor slides={d.slides} at={at} setAt={setAt} onChange={(slides) => set({ slides })} /> : (
            <>
              <ImageField value={d.image_id} onChange={(image_id) => set({ image_id })} hint="Yatay görsel en iyi görünür." />
              {!d.image_id && <ThemeField value={d.theme} onChange={(theme) => set({ theme })} />}
              <LinkField link={d.link} label={d.link_label} onChange={set} />
            </>
          )}
          <ScheduleFields value={d} onChange={set} />
          <div className="flex gap-2 pt-2">
            <button type="submit" disabled={busy} data-testid="content-save" className="btn btn-primary">{busy && <Loader2 className="h-4 w-4 animate-spin" />} Kaydet</button>
            <button type="button" onClick={() => onDone(false)} className="btn btn-ghost">Vazgeç</button>
          </div>
        </div>
      </Panel>
      <div className="lg:sticky lg:top-20">
        <p className="mb-2 text-xs font-semibold text-slate-400">Önizleme</p>
        {kind === "stories" ? <div className="mx-auto w-60 aspect-[9/16] rounded-2xl overflow-hidden"><StorySlide slide={d.slides[at]} /></div>
          : kind === "banners" ? <BannerCard banner={{ ...d, title: d.title || "Başlık" }} />
            : (
              <div className="rounded-xl border border-slate-800 bg-dock overflow-hidden">
                <div className="h-28 bg-cover bg-center" style={d.image_id ? { backgroundImage: `url(${mediaUrl(d.image_id)})` } : { background: THEMES[d.theme].bg }} />
                <div className="p-4"><p className="font-display font-bold text-slate-50 break-words">{d.title || "Başlık"}</p><p className="mt-1 text-sm text-slate-400 break-words">{d.summary}</p></div>
              </div>
            )}
      </div>
    </form>
  );
};

const Joins = ({ id }) => {
  const { data, failed, reload } = useLoad(`/campaigns/${id}/joins`);
  if (!data) return <Loading failed={failed} onRetry={reload} />;
  return data.length ? <ul className="mb-3 rounded-lg border border-slate-800 divide-y divide-slate-800">{data.map((j) => <li key={j.id} className="px-3 py-2 flex flex-wrap justify-between gap-x-3 text-sm"><span className="text-slate-200 break-all">{j.email}</span><span className="text-xs text-slate-500">{when(j.at)}</span></li>)}</ul>
    : <p className="mb-3 text-sm text-slate-500">Henüz katılan yok.</p>;
};

const ContentPage = ({ kind }) => {
  const k = KINDS[kind];
  const { data, reload, failed } = useLoad(`/content/${kind}`);
  const [edit, setEdit] = useState(null); // null | "new" | kayıt
  const [joins, setJoins] = useState(null);
  if (edit) return <Editor kind={kind} item={edit === "new" ? null : edit} onDone={(saved) => { setEdit(null); if (saved) reload(); }} />;

  const remove = async (d) => {
    if (!(await confirmAction({ title: `“${d.title}” silinsin mi?`, message: d.joins ? `${d.joins} katılım kaydı da silinir. Yalnızca gizlemek için düzenleyip “Yayında” işaretini kaldırın.` : "Yalnızca gizlemek için düzenleyip “Yayında” işaretini kaldırabilirsiniz.", confirmText: "Sil" }))) return;
    try { await adminApi.delete(`/content/${kind}/${d.id}`); toast.success("Silindi"); reload(); } catch (err) { toast.error(errorText(err, "Silinemedi")); }
  };
  return (
    <Panel testId={`admin-${kind}`} title={k.title} icon={k.icon} desc={k.desc} action={<button type="button" data-testid="content-new" onClick={() => setEdit("new")} className="btn btn-primary"><Plus className="h-4 w-4" /> Yeni {k.one}</button>}>
      {!data ? <Loading failed={failed} onRetry={reload} /> : !data.length ? <p className="py-10 text-center text-sm text-slate-500">Henüz {k.one} yok.</p> : (
        <ul className="divide-y divide-slate-800">
          {data.map((d) => {
            const face = d.slides ? d.slides.find((s) => s.image_id) || d.slides[0] : d;
            return (
              <li key={d.id} data-testid="content-row">
                <div className="py-3 flex items-center gap-3 sm:gap-4">
                  <span className={`h-12 w-12 shrink-0 bg-cover bg-center ${d.slides ? "rounded-full" : "rounded-lg"}`} style={face.image_id ? { backgroundImage: `url(${mediaUrl(face.image_id)})` } : { background: THEMES[face.theme].bg }} />
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2"><b className="text-sm text-slate-100 break-words min-w-0">{d.title}</b><Badge tone={STATES[d.state][1]} testId="content-state">{STATES[d.state][0]}</Badge></p>
                    <p className="mt-0.5 text-xs text-slate-500">{[d.slides && `${d.slides.length} sayfa · ${d.views} izlenme`, `${d.clicks} tıklama`, d.starts_at && `Başlangıç ${when(d.starts_at)}`, d.ends_at && `Bitiş ${when(d.ends_at)}`].filter(Boolean).join(" · ")}</p>
                    {d.joinable && <button type="button" data-testid="campaign-joins" onClick={() => setJoins(joins === d.id ? null : d.id)} className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-amber-400"><Users className="h-3.5 w-3.5" /> {d.joins} katılan</button>}
                  </div>
                  <button type="button" onClick={() => setEdit(d)} className="p-2 text-slate-400 hover:text-amber-300" aria-label={`${d.title}: düzenle`}><Pencil className="h-4 w-4" /></button>
                  <button type="button" onClick={() => remove(d)} className="p-2 text-slate-400 hover:text-rose-400" aria-label={`${d.title}: sil`}><Trash2 className="h-4 w-4" /></button>
                </div>
                {joins === d.id && <Joins id={d.id} />}
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
};

export default ContentPage;
