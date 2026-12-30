import { useEffect, useState } from "react";
import { ArrowRight, BarChart3, FlaskConical, Hash, Loader2, NotebookPen, ScanSearch, Ticket, Trophy } from "lucide-react";
import Banners from "@/components/site/Banners";
import Campaigns from "@/components/site/Campaigns";
import Stories from "@/components/site/Stories";
import { useSite } from "@/context/SiteContext";
import { Panel, Label } from "@/components/Panel";
import { ComboBalls } from "@/components/Ball";
import { StateBadge } from "@/components/iddaa/IddaaSlip";
import { fmtDay } from "@/components/coupon/ResultTab";
import { useCoupon } from "@/context/CouponContext";
import { GAMES, GAME_IDS, gameOf } from "@/lib/games";
import { fmtOdd, fmtWhen, useIddaa } from "@/lib/iddaa";
import { fmt, playApi } from "@/lib/api";
import { money } from "@/lib/money";
import { SpendingNotices } from "@/components/plays/GuardNotice";
import { levelText, pendingText } from "@/lib/plays";

const FAILED = Symbol("failed");
const today = () => new Date().toLocaleDateString("sv-SE"); // yerel YYYY-AA-GG

const Stat = ({ label, value, sub, testId }) => (
  <div className="rounded-xl border border-slate-800 bg-slate-950/40 p-3 sm:p-4 min-w-0">
    <p className="text-xs text-slate-400">{label}</p>
    <p data-testid={testId} className="font-mono text-2xl font-bold text-slate-50 mt-1 tabular-nums break-all">{value}</p>
    {sub && <p className="text-[11px] text-slate-500 mt-0.5">{sub}</p>}
  </div>
);

const GoButton = ({ onClick, children, testId }) => (
  <button type="button" onClick={onClick} data-testid={testId} className="inline-flex items-center gap-1 text-sm font-semibold text-amber-400 hover:text-amber-300">
    {children} <ArrowRight className="h-4 w-4" />
  </button>
);

const poolText = (p, g) => {
  if (p === undefined) return "…";
  if (p === FAILED) return "Bilgi alınamadı";
  if (p.loading) return "Yükleniyor";
  return p.total_combinations ? `${fmt(p.total_combinations)} / ${fmt(g.total)}` : "Havuz boş";
};

// Bir oyunun havuzu, son çekilişi ve öne çıkan sayıları
export const GameCard = ({ game, onTab }) => {
  const [data, setData] = useState({});

  useEffect(() => {
    let alive = true;
    const load = (key, req) => req.then((r) => r.data).catch(() => FAILED).then((v) => alive && setData((d) => ({ ...d, [key]: v })));
    load("pool", game.poolApi.get("/stats"));
    load("latest", game.drawApi.get("/latest"));
    load("stats", game.drawApi.get("/stats/summary"));
    return () => { alive = false; };
  }, [game]);

  const { pool, latest, stats } = data;
  const ready = stats && stats !== FAILED && stats.total_draws > 0;
  const openDraws = () => { localStorage.setItem("draws-game", game.id); onTab("draws"); };

  return (
    <Panel testId={`dash-game-${game.id}`} title={game.label} icon={game.icon}>
      <div className="space-y-5">
        <div>
          <Label>Son çekiliş{latest?.draw_date ? ` · ${fmtDay(latest.draw_date)}` : ""}</Label>
          <div className="mt-2 min-h-8">
            {latest === undefined ? <Loader2 className="h-5 w-5 animate-spin text-amber-400" />
              : latest === FAILED ? <p className="text-sm text-slate-500">Çekiliş bilgisi alınamadı.</p>
                : latest ? <ComboBalls main={latest.main_numbers} bonus={latest.bonus_number} />
                  : <p className="text-sm text-slate-500">Henüz çekiliş girilmedi.</p>}
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
          <div className="col-span-2"><dt className="text-xs text-slate-500">Kombinasyon havuzu</dt><dd data-testid={`dash-pool-${game.id}`} className="font-mono font-semibold text-slate-100">{poolText(pool, game)}</dd></div>
          <div><dt className="text-xs text-slate-500">En çok çıkan</dt><dd className="font-semibold text-slate-100">{ready ? `${stats.most_frequent[0].number} (${stats.most_frequent[0].count} kez)` : "—"}</dd></div>
          <div><dt className="text-xs text-slate-500">En uzun süredir çıkmayan</dt><dd className="font-semibold text-slate-100">{ready ? `${stats.most_overdue[0].number} (${stats.most_overdue[0].draws_since} çekiliş)` : "—"}</dd></div>
        </dl>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          <GoButton testId={`dash-pool-link-${game.id}`} onClick={() => onTab(game.poolTab)}>Havuz</GoButton>
          <GoButton testId={`dash-draws-link-${game.id}`} onClick={openDraws}>{ready ? `${stats.total_draws} çekiliş` : "Çekilişler"}</GoButton>
        </div>
      </div>
    </Panel>
  );
};

const IddaaCard = ({ onTab }) => {
  const { user, authReady, matches, coupons, loading } = useIddaa();
  const waiting = matches.filter((m) => !m.result);
  const day = today();
  const upcoming = waiting.filter((m) => m.match_date >= day);
  const overdue = waiting.length - upcoming.length;
  const count = (s) => coupons.filter((c) => c.status === s).length;

  return (
    <Panel testId="dash-iddaa" title="İddaa" icon={Trophy}
      action={<div className="flex flex-wrap gap-x-5 gap-y-2"><GoButton testId="dash-iddaa-link" onClick={() => onTab("iddaa")}>Maçlar & Kupon</GoButton><GoButton testId="dash-results-link" onClick={() => onTab("iddaaresults")}>Maç Sonuçları</GoButton></div>}>
      {!authReady || (loading && !matches.length) ? <Loader2 className="h-6 w-6 animate-spin text-amber-400" /> : !user ? (
        <p data-testid="dash-iddaa-guest" className="text-sm text-slate-400">Maçlarınızın ve kuponlarınızın özeti giriş yapınca burada görünür.</p>
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Stat testId="dash-upcoming" label="Yaklaşan maç" value={upcoming.length} sub="bugün ve sonrası" />
            <Stat testId="dash-overdue" label="Skoru girilmemiş" value={overdue} sub="tarihi geçmiş maç" />
            <Stat testId="dash-coupons-pending" label="Bekleyen kupon" value={count("pending")} sub={`toplam ${coupons.length} kupon`} />
            <Stat testId="dash-coupons-won" label="Kazanan kupon" value={count("won")} sub={`${count("lost")} kaybeden`} />
          </div>
          <div className="grid lg:grid-cols-2 gap-6">
            <div>
              <Label>Sıradaki maçlar</Label>
              {upcoming.length ? (
                <ul className="mt-2 divide-y divide-slate-800">
                  {upcoming.slice(0, 4).map((m) => (
                    <li key={m.id} className="py-2.5"><p className="text-sm font-semibold text-slate-100 break-words">{m.home} - {m.away}</p><p className="text-xs text-slate-500 mt-0.5"><span className="font-mono">{m.code}</span> · {fmtWhen(m)}</p></li>
                  ))}
                </ul>
              ) : <p className="text-sm text-slate-500 mt-2">Yaklaşan maç yok.</p>}
            </div>
            <div>
              <Label>Son kuponlar</Label>
              {coupons.length ? (
                <ul className="mt-2 divide-y divide-slate-800">
                  {coupons.slice(0, 4).map((c) => (
                    <li key={c.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0"><p className="text-sm font-semibold text-slate-100 break-words">{c.name}</p><p className="text-xs text-slate-500 mt-0.5">{c.selections.length} maç · oran {fmtOdd(c.effective_odd)}</p></div>
                      <StateBadge state={c.status} coupon />
                    </li>
                  ))}
                </ul>
              ) : <p className="text-sm text-slate-500 mt-2">Henüz iddaa kuponu yok.</p>}
            </div>
          </div>
        </div>
      )}
    </Panel>
  );
};

const NetCard = ({ onTab }) => {
  const { user, authReady, playsVersion, guard } = useCoupon();
  const [data, setData] = useState(null);
  useEffect(() => {
    if (!user) { setData(null); return undefined; }
    let live = true;
    playApi.get("/summary").then((r) => live && setData(r.data.current)).catch(() => live && setData(FAILED));
    return () => { live = false; };
  }, [user, playsVersion]);
  const waiting = data && data !== FAILED && pendingText(data);
  return (
    <Panel testId="dash-net" title="Bu ay net" icon={NotebookPen} action={<GoButton testId="dash-net-link" onClick={() => onTab("harcama")}>Harcama Günlüğüm</GoButton>}>
      {!authReady ? null : !user ? <p className="text-sm text-slate-400">Harcama ve kazancınızın özeti giriş yapınca burada görünür.</p>
        : data === FAILED ? <p className="text-sm text-slate-500">Özet alınamadı.</p>
          : !data ? <Loader2 className="h-5 w-5 animate-spin text-amber-400" /> : (
            <div>
              <p data-testid="dash-net-value" className="font-display text-3xl sm:text-4xl font-black text-slate-50 tabular-nums break-words">{money(data.net)}</p>
              <p className="mt-1.5 text-sm text-slate-400">Harcanan {money(data.spent)} · Kazanılan {waiting && !data.won ? "belli değil" : money(data.won)}</p>
              {waiting && <p className="mt-1.5 text-xs text-amber-300">{waiting}</p>}
              {levelText(guard) && <p data-testid="dash-limit" className="mt-1.5 text-xs text-slate-300">{levelText(guard)}</p>}
            </div>
          )}
    </Panel>
  );
};

const DraftsCard = () => {
  const { user, authReady, drafts, setOpen } = useCoupon();
  return (
    <Panel testId="dash-drafts" title="Taslak Kuponlarım" icon={Ticket} action={<GoButton testId="dash-drafts-open" onClick={() => setOpen(true)}>Kupon kutusunu aç</GoButton>}>
      {!authReady ? null : !user ? <p className="text-sm text-slate-400">Kaydettiğiniz şans oyunu kuponları giriş yapınca burada görünür.</p>
        : drafts.length ? (
          <ul className="divide-y divide-slate-800">
            {drafts.slice(0, 4).map((c) => (
              <li key={c.id} className="py-2.5 flex items-center justify-between gap-3">
                <p className="min-w-0 text-sm font-semibold text-slate-100 break-words">{c.name}</p>
                <p className="shrink-0 text-xs text-slate-500">{gameOf(c.game).label} · {c.columns.length} kolon</p>
              </li>
            ))}
            {drafts.length > 4 && <li className="pt-2.5 text-xs text-slate-500">ve {drafts.length - 4} kupon daha</li>}
          </ul>
        ) : <p className="text-sm text-slate-500">Henüz taslak kupon kaydetmediniz.</p>}
    </Panel>
  );
};

const TOOLS = [
  { id: "ids", label: "Otomatik ID Üreteci", icon: Hash },
  { id: "draws", label: "Çekilişler", icon: BarChart3 },
  { id: "bulk", label: "Toplu ID Sorgu", icon: ScanSearch },
  { id: "test", label: "Geriye Dönük Test", icon: FlaskConical },
];

const DashboardPage = ({ onTab }) => {
  const { banners, stories, campaigns } = useSite();
  return (
  <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-28 space-y-6" data-testid="dashboard-page">
    <h1 className="sr-only">Dashboard</h1>
    <Stories stories={stories} onTab={onTab} />
    <Banners banners={banners} onTab={onTab} />
    <Campaigns campaigns={campaigns} onTab={onTab} />
    <SpendingNotices />
    <NetCard onTab={onTab} />
    <IddaaCard onTab={onTab} />
    <div className="grid lg:grid-cols-2 gap-6 items-start">
      {GAME_IDS.map((id) => <GameCard key={id} game={GAMES[id]} onTab={onTab} />)}
    </div>
    <div className="grid lg:grid-cols-2 gap-6 items-start">
      <DraftsCard />
      <Panel testId="dash-tools" title="Araçlar">
        <div className="grid sm:grid-cols-2 gap-2">
          {TOOLS.map((t) => (
            <button key={t.id} type="button" data-testid={`dash-tool-${t.id}`} onClick={() => onTab(t.id)}
              className="flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/40 px-4 py-3 text-left text-sm font-semibold text-slate-200 hover:border-amber-500">
              <t.icon className="h-4 w-4 text-amber-400 shrink-0" />{t.label}
            </button>
          ))}
        </div>
      </Panel>
    </div>
  </main>
  );
};

export default DashboardPage;
