import { useState } from "react";
import { Activity, ChevronDown, Monitor, Smartphone, Tablet } from "lucide-react";
import { Panel, Label } from "@/components/Panel";
import { ago, pageLabel, useLoad } from "@/admin/lib";
import { Badge, Loading } from "@/admin/parts";

const DEVICE = { desktop: [Monitor, "Bilgisayar"], mobile: [Smartphone, "Telefon"], tablet: [Tablet, "Tablet"] };
const eventText = (e) => ({
  view: `${pageLabel(e.page)} sayfasını açtı`, banner_click: `“${e.title}” bannerına tıkladı`, story_open: `“${e.title}” hikâyesini izledi`,
  story_click: `“${e.title}” hikâyesindeki düğmeye bastı`, campaign_open: `“${e.title}” kampanyasını açtı`,
}[e.kind]);
const clock = (iso) => new Date(iso).toLocaleTimeString("tr-TR");

const Visitor = ({ v }) => {
  const [open, setOpen] = useState(false);
  const [Icon, device] = DEVICE[v.device] || DEVICE.desktop;
  return (
    <li>
      <button type="button" data-testid="visitor-row" aria-expanded={open} onClick={() => setOpen(!open)} className="w-full py-3 flex items-center gap-3 text-left">
        <Icon className="h-5 w-5 shrink-0 text-slate-400" aria-label={device} />
        <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-slate-100">{v.member ? "Üye" : "Ziyaretçi"} {v.key}</span><span className="block text-xs text-slate-400">{pageLabel(v.page)} · {v.views} sayfa · {ago(v.last_at)}</span></span>
        {v.online ? <Badge tone="green">Çevrimiçi</Badge> : <Badge>Ayrıldı</Badge>}
        <ChevronDown className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <ol className="mb-3 ml-8 border-l border-slate-700 pl-4 space-y-1.5">{v.events.map((e, i) => <li key={i} className="text-sm text-slate-300"><span className="font-mono text-xs text-slate-500 mr-2">{clock(e.at)}</span>{eventText(e)}</li>)}</ol>}
    </li>
  );
};

const VisitorsPage = () => {
  const [who, setWho] = useState("guest");
  const { data, failed, reload } = useLoad(`/visitors?who=${who}`, 5000);
  return (
    <Panel testId="admin-visitors" title="Canlı hareketler" icon={Activity} desc="5 saniyede bir yenilenir. Kimlik ya da IP tutulmaz; kayıtlar 30 gün sonra silinir."
      action={<select aria-label="Kimler" className="field" value={who} onChange={(e) => setWho(e.target.value)}><option value="guest">Kayıtsız ziyaretçiler</option><option value="member">Giriş yapmış üyeler</option><option value="all">Hepsi</option></select>}>
      {!data ? <Loading failed={failed} onRetry={reload} /> : (
        <>
          {failed && <p className="mb-3 text-sm text-amber-300">Bağlantı koptu; son alınan bilgiler görünüyor.</p>}
          <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1 text-sm text-slate-400">
            <span><b data-testid="visitors-online" className="font-mono text-2xl text-slate-50">{data.online}</b> şu an sitede</span>
            <span><b className="font-mono text-slate-200">{data.last_day}</b> son 24 saatte</span>
          </div>
          {data.online > 0 && <div className="mt-4"><Label>Şu an açık sayfalar</Label><div className="mt-2 flex flex-wrap gap-1.5">{Object.entries(data.pages).sort((a, b) => b[1] - a[1]).map(([p, n]) => <Badge key={p}>{pageLabel(p)} · {n}</Badge>)}</div></div>}
          {data.items.length ? <ul className="mt-4 divide-y divide-slate-800">{data.items.map((v) => <Visitor key={v.key + v.first_at} v={v} />)}</ul> : <p className="py-10 text-center text-sm text-slate-500">Son 24 saatte hareket yok.</p>}
        </>
      )}
    </Panel>
  );
};

export default VisitorsPage;
