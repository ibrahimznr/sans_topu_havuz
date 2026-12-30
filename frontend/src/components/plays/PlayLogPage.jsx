import { useEffect, useState } from "react";
import { CalendarRange, ChartColumn, Loader2, PieChart, UserRound } from "lucide-react";
import { toast } from "sonner";
import { errorText, fmt, playApi } from "@/lib/api";
import { useCoupon } from "@/context/CouponContext";
import { AuthForm } from "@/components/coupon/CouponDock";
import { Label, Panel } from "@/components/Panel";
import { money } from "@/lib/money";
import { MONTHS, monthLabel, pendingText, todayTR } from "@/lib/plays";
import MonthChart from "@/components/plays/MonthChart";
import LimitPanels from "@/components/plays/LimitPanels";
import { SpendingNotices, SupportNote } from "@/components/plays/GuardNotice";
import RecordList from "@/components/plays/RecordList";

const Small = ({ label, value, testId }) => (
  <div className="min-w-0"><dt className="text-xs text-slate-400">{label}</dt><dd data-testid={testId} className="mt-1 text-lg font-bold text-slate-100 tabular-nums break-words">{value}</dd></div>
);

const PlayLogPage = () => {
  const { user, authReady, playsVersion, playsChanged } = useCoupon();
  const today = todayTR();
  const [year, setYear] = useState(Number(today.slice(0, 4)));
  const [month, setMonth] = useState(Number(today.slice(5, 7)));
  const [data, setData] = useState(null);

  useEffect(() => {
    if (!user) { setData(null); return undefined; }
    let live = true;
    playApi.get("/summary", { params: { year, month } }).then((r) => live && setData(r.data)).catch((e) => live && toast.error(errorText(e, "Günlük yüklenemedi")));
    return () => { live = false; };
  }, [user, year, month, playsVersion]);

  const c = data?.current;
  const years = [...new Set([...(data?.years || []), year, Number(today.slice(0, 4))])].sort((a, b) => b - a);
  const waiting = pendingText(c);
  const yearWaiting = pendingText(data?.year);

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-28 space-y-6" data-testid="play-log-page">
      <section className="rise pt-10 sm:pt-14 pb-2">
        <h1 className="font-display text-4xl sm:text-5xl font-black tracking-tight text-slate-50 leading-[1.02]">Harcama <span className="text-amber-400">Günlüğüm</span></h1>
        <p className="text-slate-400 mt-4 max-w-2xl leading-relaxed">Oynadığınız kuponların harcaması, kazancı ve net sonucu. Kayıtları yalnızca siz görürsünüz.</p>
      </section>
      {!authReady ? <Loader2 className="h-6 w-6 animate-spin text-amber-400" /> : !user ? (
        <Panel testId="plays-login" title="Giriş yapın" icon={UserRound}><div className="max-w-sm"><AuthForm purpose="Harcama günlüğünüzü tutmak için" /></div></Panel>
      ) : !c ? <Loader2 className="h-6 w-6 animate-spin text-amber-400" /> : (
        <>
          <SpendingNotices />
          <Panel testId="plays-month">
            <div className="flex gap-3 mb-6">
              <select aria-label="Ay" data-testid="plays-month-select" className="field min-w-0" value={month} onChange={(e) => setMonth(Number(e.target.value))}>{MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select>
              <select aria-label="Yıl" data-testid="plays-year-select" className="field min-w-0" value={year} onChange={(e) => setYear(Number(e.target.value))}>{years.map((y) => <option key={y} value={y}>{y}</option>)}</select>
            </div>
            <Label>{monthLabel(data.month)} net sonuç{waiting ? " (kesin değil)" : ""}</Label>
            <p data-testid="plays-net" className="mt-2 font-display text-5xl sm:text-6xl font-black tracking-tight text-slate-50 tabular-nums break-words">{money(c.net)}</p>
            {waiting && <p data-testid="plays-pending" className="mt-2 text-sm text-amber-300">{waiting}</p>}
            <dl className="mt-6 grid grid-cols-2 lg:grid-cols-4 gap-x-4 gap-y-5">
              <Small testId="plays-spent" label="Harcanan" value={money(c.spent)} />
              <Small testId="plays-won" label={waiting ? "Kazanılan (şimdiye kadar)" : "Kazanılan"} value={waiting && !c.won ? "Belli değil" : money(c.won)} />
              <Small testId="plays-days" label="Oynanan gün" value={fmt(c.days)} />
              <Small testId="plays-columns" label="Kolon sayısı" value={fmt(c.columns)} />
            </dl>
          </Panel>
          <div className="grid lg:grid-cols-[1.5fr_1fr] gap-6 items-start">
            <Panel testId="plays-months" title="Son 12 ay" desc={`${monthLabel(data.months[0].month)} - ${monthLabel(data.month)}`} icon={ChartColumn}><MonthChart months={data.months} /></Panel>
            <div className="space-y-6">
              <Panel testId="plays-year" title={`${data.month.slice(0, 4)} başından beri`} desc={`${monthLabel(data.month)} sonuna kadar`} icon={CalendarRange}>
                <p data-testid="plays-year-net" className="font-display text-3xl font-black text-slate-50 tabular-nums break-words">{money(data.year.net)}</p>
                <p data-testid="plays-back" className="mt-2 text-sm text-slate-300">{data.year.back_per_100 == null ? "Bu dönemde harcama yok." : `Her 100 TL'nin ${data.year.back_per_100.toLocaleString("tr-TR", { maximumFractionDigits: 2 })} TL'si geri döndü.`}</p>
                {yearWaiting && <p className="mt-2 text-xs text-amber-300">{yearWaiting}</p>}
              </Panel>
              <Panel testId="plays-games" title="Oyuna göre" desc={monthLabel(data.month)} icon={PieChart}>
                {!data.games.length ? <p className="text-sm text-slate-400">Bu ay kayıt yok.</p> : (
                  <ul className="divide-y divide-slate-800">
                    {data.games.map((g) => (
                      <li key={g.game} className="py-3 first:pt-0 last:pb-0">
                        <div className="flex justify-between gap-3 text-sm"><span className="font-semibold text-slate-100 break-words">{g.game}</span><span className="tabular-nums text-slate-100 shrink-0">{money(g.spent)}</span></div>
                        <div className="mt-1.5 h-2 rounded-full bg-slate-800"><div className="h-full rounded-full" style={{ width: `${c.spent ? (100 * g.spent) / c.spent : 0}%`, background: "var(--plays-spent)" }} /></div>
                        <p className="mt-1.5 text-xs text-slate-500">{[c.spent > 0 && `harcamanın %${Math.round((100 * g.spent) / c.spent)}'i`, g.columns > 0 && `${fmt(g.columns)} kolon`, `kazanç ${money(g.won)}${g.pending ? " (kesin değil)" : ""}`].filter(Boolean).join(" · ")}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            </div>
          </div>
          <RecordList year={year} month={month} version={playsVersion} onChanged={playsChanged} />
          <LimitPanels />
        </>
      )}
      <SupportNote />
    </main>
  );
};

export default PlayLogPage;
