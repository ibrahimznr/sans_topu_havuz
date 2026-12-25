import { useState } from "react";
import { AlertTriangle } from "lucide-react";
import { Panel } from "@/components/Panel";
import { fmt } from "@/lib/api";
import { GAME_LABELS, useLoad } from "@/admin/lib";
import { Loading } from "@/admin/parts";

const Tile = ({ label, value, note, onClick }) => (
  <button type="button" onClick={onClick} className="panel p-4 sm:p-5 text-left hover:!border-amber-500 min-w-0">
    <span className="block text-xs text-slate-400">{label}</span>
    <span className="block mt-1 font-mono text-2xl font-bold text-slate-50">{fmt(value)}</span>
    <span className="block mt-1 text-xs text-slate-500">{note}</span>
  </button>
);

const day = (d) => new Date(`${d}T12:00`).toLocaleDateString("tr-TR", { day: "numeric", month: "short" });

// Tek seri: günlük ziyaret sayısı. Üzerine gelince ya da odaklanınca gün ve değer yazar.
const VisitsChart = ({ rows }) => {
  const [on, setOn] = useState(null);
  const max = Math.max(1, ...rows.map((r) => r.n));
  const cur = rows[on ?? rows.length - 1];
  return (
    <div>
      <p className="text-sm text-slate-300 mb-3" aria-live="polite"><b className="font-mono text-slate-50">{fmt(cur.n)}</b> ziyaret · {day(cur.day)}</p>
      <div className="flex items-end h-36 border-b border-slate-700" onMouseLeave={() => setOn(null)}>
        {rows.map((r, i) => (
          <button key={r.day} type="button" onMouseEnter={() => setOn(i)} onFocus={() => setOn(i)} onBlur={() => setOn(null)} aria-label={`${day(r.day)}: ${r.n} ziyaret`}
            className="h-full flex-1 flex items-end justify-center px-px outline-none">
            <span className={`w-full max-w-6 rounded-t bg-amber-500 ${on === null || on === i ? "" : "opacity-40"}`} style={{ height: r.n ? `${Math.max(3, (r.n / max) * 100)}%` : 0 }} />
          </button>
        ))}
      </div>
      <div className="flex justify-between mt-1.5 text-[11px] text-slate-500"><span>{day(rows[0].day)}</span><span>{day(rows[rows.length - 1].day)}</span></div>
    </div>
  );
};

const OverviewPage = ({ onPage }) => {
  const { data: d, failed, reload } = useLoad("/overview", 30000);
  if (!d) return <Loading failed={failed} onRetry={reload} />;
  const coupons = Object.entries(d.coupons);
  const top = Math.max(1, ...coupons.map(([, n]) => n));
  return (
    <div className="space-y-6" data-testid="admin-overview">
      {d.missing_legal.length > 0 && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
          <AlertTriangle className="h-5 w-5 shrink-0" />
          <p>Yayınlanmamış metin: {d.missing_legal.join(", ")}. <button type="button" onClick={() => onPage("settings")} className="font-semibold underline underline-offset-2">Ayarlar'da hazırla</button></p>
        </div>
      )}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Tile label="Şu an sitede" value={d.online_guests + d.online_members} note={`${d.online_guests} ziyaretçi · ${d.online_members} üye`} onClick={() => onPage("visitors")} />
        <Tile label="Kayıtlı kullanıcı" value={d.users} note={`Son 7 günde ${d.new_users} yeni`} onClick={() => onPage("users")} />
        <Tile label="Yayındaki içerik" value={d.live.banners + d.live.stories} note={`${d.live.banners} banner · ${d.live.stories} hikâye`} onClick={() => onPage("banners")} />
        <Tile label="Süren kampanya" value={d.live.campaigns} note="şu anda yayında" onClick={() => onPage("campaigns")} />
      </div>
      <div className="grid lg:grid-cols-2 gap-6 items-start">
        <Panel title="Günlük ziyaret" desc="Son 14 gün"><VisitsChart rows={d.visits} /></Panel>
        <Panel title="Oynanan oyunlar" desc="Üyelerin kaydettiği kuponlar">
          <ul className="space-y-4">
            {coupons.map(([g, n]) => (
              <li key={g}>
                <div className="flex justify-between text-sm"><span className="text-slate-200">{GAME_LABELS[g] || g}</span><span className="font-mono text-slate-100">{fmt(n)}</span></div>
                <div className="mt-1.5 h-2 rounded-full bg-slate-800"><div className="h-full rounded-full bg-amber-500" style={{ width: `${(n / top) * 100}%` }} /></div>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </div>
  );
};

export default OverviewPage;
