import { useEffect, useState } from "react";
import { ArrowRight, Check, Loader2, Megaphone } from "lucide-react";
import { toast } from "sonner";
import { Panel } from "@/components/Panel";
import RichText from "@/components/site/RichText";
import { errorText } from "@/lib/api";
import { useCoupon } from "@/context/CouponContext";
import { THEMES, followLink, mediaUrl, siteApi, track } from "@/lib/site";

const left = (iso) => {
  const h = Math.floor((new Date(iso) - Date.now()) / 36e5);
  return h < 1 ? "Son 1 saat" : h < 48 ? `Son ${h} saat` : `Son ${Math.floor(h / 24)} gün`;
};

const Campaign = ({ c, joined, onJoined, onTab }) => {
  const { user, setOpen: openDock } = useCoupon();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const join = async () => {
    if (!user) { toast.info("Katılmak için kupon kutusundan giriş yapın"); openDock(true); return; }
    setBusy(true);
    try { await siteApi.post(`/campaigns/${c.id}/join`); onJoined(c.id); toast.success("Kampanyaya katıldınız"); }
    catch (err) { toast.error(errorText(err, "Katılım kaydedilemedi")); }
    finally { setBusy(false); }
  };
  return (
    <article data-testid="site-campaign" className="rounded-xl border border-slate-800 bg-slate-950/40 overflow-hidden flex flex-col">
      <div className="h-32 bg-cover bg-center" style={c.image_id ? { backgroundImage: `url(${mediaUrl(c.image_id)})` } : { background: (THEMES[c.theme] || THEMES.amber).bg }} />
      <div className="p-4 flex-1 flex flex-col gap-2 min-w-0">
        <div className="flex items-start justify-between gap-3">
          <h3 className="font-display font-bold text-slate-50 break-words min-w-0">{c.title}</h3>
          {c.ends_at && <span className="shrink-0 rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-300">{left(c.ends_at)}</span>}
        </div>
        {c.summary && <p className="text-sm text-slate-400 break-words">{c.summary}</p>}
        {open && <RichText text={c.body} />}
        <div className="mt-auto pt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
          {c.joinable && (joined
            ? <span data-testid="campaign-joined" className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-300"><Check className="h-4 w-4" /> Katıldınız</span>
            : <button type="button" data-testid="campaign-join" onClick={join} disabled={busy} className="btn btn-primary">{busy && <Loader2 className="h-4 w-4 animate-spin" />} Katıl</button>)}
          {c.body && <button type="button" aria-expanded={open} onClick={() => { if (!open) track("campaign_open", { ref: c.id }); setOpen(!open); }} className="text-sm font-semibold text-amber-400 hover:text-amber-300">{open ? "Kapat" : "Detaylar"}</button>}
          {c.link && <button type="button" onClick={() => { track("campaign_open", { ref: c.id }); followLink(c.link, onTab); }} className="inline-flex items-center gap-1 text-sm font-semibold text-amber-400 hover:text-amber-300">{c.link_label || "İncele"} <ArrowRight className="h-4 w-4" /></button>}
        </div>
      </div>
    </article>
  );
};

const Campaigns = ({ campaigns, onTab }) => {
  const { user } = useCoupon();
  const [joined, setJoined] = useState([]);
  const any = campaigns.some((c) => c.joinable);
  useEffect(() => {
    if (!user || !any) { setJoined([]); return; }
    siteApi.get("/my-campaigns").then(({ data }) => setJoined(data)).catch(() => {});
  }, [user, any]);
  if (!campaigns.length) return null;
  return (
    <Panel testId="site-campaigns" title="Kampanyalar" icon={Megaphone}>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 items-start">
        {campaigns.map((c) => <Campaign key={c.id} c={c} joined={joined.includes(c.id)} onJoined={(id) => setJoined((l) => [...l, id])} onTab={onTab} />)}
      </div>
    </Panel>
  );
};

export default Campaigns;
