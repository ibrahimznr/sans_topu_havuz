import { useEffect, useState } from "react";
import { Scale, Undo2 } from "lucide-react";
import { couponApi, playApi } from "@/lib/api";
import { MAX_COLUMNS, useCoupon } from "@/context/CouponContext";
import { useSite } from "@/context/SiteContext";
import { ALL_BONUSES, BONUS_MAX, bonusCounts, isBalanced, missingBonuses, prizeChance, spread, takenBonuses } from "@/lib/bonus";

const money = (v) => `${v.toLocaleString("tr-TR", { maximumFractionDigits: 2 })} TL`;
const percent = (v) => `%${(v * 100).toLocaleString("tr-TR", { maximumFractionDigits: 2 })}`;

export const BonusControls = () => {
  const { balanced, setBalanced, balanceBonuses, canUndoBalance, undoBalance, coupons } = useCoupon();
  const columns = coupons.sanstopu.columns;
  const off = columns.length > 0 && !isBalanced(columns);
  return (
    <div className="space-y-2.5 pb-1" data-testid="bonus-controls">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-slate-100">Dengeli Artı Top</p>
          <p className="text-[11px] text-slate-500">{balanced ? "Yeni kolona kuponda en az kullanılan artı top verilir" : "Yeni kolon havuzdaki artı topuyla eklenir"}</p>
        </div>
        <button type="button" role="switch" aria-checked={balanced} aria-label="Dengeli Artı Top" data-testid="bonus-balanced-switch" onClick={() => setBalanced(!balanced)}
          className={`relative h-6 w-11 shrink-0 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${balanced ? "bg-amber-500" : "bg-slate-700"}`}>
          <span className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${balanced ? "translate-x-5" : ""}`} />
        </button>
      </div>
      {columns.length > 0 && (
        <>
          <div className="flex gap-2">
            <button type="button" data-testid="bonus-balance" data-highlight={off} onClick={balanceBonuses} className={`btn ${off ? "btn-primary" : "btn-ghost"} flex-1 min-w-0 justify-center !px-3 text-sm`}><Scale className="h-4 w-4 shrink-0" /> Artı Topları Dengele</button>
            <button type="button" data-testid="bonus-undo" onClick={undoBalance} disabled={!canUndoBalance} className="btn btn-ghost shrink-0 !px-3 text-sm"><Undo2 className="h-4 w-4" /> Geri Al</button>
          </div>
          {off && <p className="text-[11px] text-amber-300" data-testid="bonus-unbalanced">Artı toplar bu kuponda dengeli dağılmıyor.</p>}
        </>
      )}
    </div>
  );
};

export const BonusPicker = ({ columns, index, onDone }) => {
  const { setBonus } = useCoupon();
  const counts = bonusCounts(columns);
  const taken = takenBonuses(columns, index);
  const current = columns[index].bonus_number;
  return (
    <div className="mt-2.5 pt-2.5 border-t border-slate-700/60" data-testid="bonus-picker">
      <p className="text-[11px] text-slate-400 mb-1.5">Artı top seçin. Altındaki sayı, kuponda kaç kez geçtiğidir.</p>
      <div className="grid grid-cols-7 gap-1">
        {ALL_BONUSES.map((b) => (
          <button key={b} type="button" data-testid={`bonus-pick-${b}`} disabled={taken.has(b)} aria-pressed={b === current} aria-label={`Artı top ${b}, kuponda ${counts[b]} kez`}
            title={taken.has(b) ? "Aynı beşli bu artı topla kuponda var" : undefined} onClick={() => { setBonus(index, b); onDone(); }}
            className={`rounded-md border py-1 font-mono text-xs font-bold disabled:opacity-30 ${b === current ? "border-rose-500 bg-rose-500/20 text-rose-200" : "border-slate-700 text-slate-200 hover:border-amber-500"}`}>
            {b}<span className="block text-[10px] font-normal text-slate-500">{counts[b]}</span>
          </button>
        ))}
      </div>
    </div>
  );
};

// p3 yalnızca ana sayılara bağlıdır: artı top değişince yeniden sorulmaz
const RANDOM_20 = "%26,3"; // rastgele 20 kolonun p3 ortalaması (tests/test_optimizer.py ölçer)
const REPORT_KEY = "coupon-report-closed";
const useThreePlus = (columns) => {
  const key = [...new Set(columns.map((c) => c.main_numbers.join(",")))].sort().join("|");
  const [state, setState] = useState({ key: null, p3: null });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    const fives = key.split("|").map((f) => f.split(",").map(Number));
    (fives.length > MAX_COLUMNS ? playApi : couponApi).post("/three-plus", { fives })
      .then(({ data }) => live && setState({ key, p3: data.p3 }))
      .catch(() => live && setState({ key, p3: null }));
    return () => { live = false; };
  }, [key, attempt]);
  return { ready: state.key === key, p3: state.p3, retry: () => { setState({ key: null, p3: null }); setAttempt((a) => a + 1); } };
};

const Row = ({ label, children, testId }) => (
  <div className="flex items-baseline justify-between gap-3">
    <dt className="text-slate-400 shrink-0">{label}</dt>
    <dd data-testid={testId} className="font-semibold text-slate-100 text-right">{children}</dd>
  </div>
);

// cost: ödenen gerçek tutar (oynanan grup); balance: artı top dengesi satırı
export const CouponReport = ({ columns, cost = null, balance = false }) => {
  const { settings } = useSite();
  const [open, setOpen] = useState(() => localStorage.getItem(REPORT_KEY) !== "1");
  const { ready, p3, retry } = useThreePlus(columns);
  const missing = missingBonuses(columns);
  const k = BONUS_MAX - missing.length;
  const price = settings.sanstopu_column_price ?? 15;
  const dist = spread(columns);
  const failed = <button type="button" onClick={retry} className="text-amber-400 underline underline-offset-2">Hesaplanamadı, yeniden dene</button>;
  const chance = k === BONUS_MAX ? 1 : ready && p3 != null ? prizeChance(k, p3) : null;
  return (
    <details open={open} onToggle={(e) => { setOpen(e.currentTarget.open); localStorage.setItem(REPORT_KEY, e.currentTarget.open ? "0" : "1"); }}
      className="rounded-xl border border-slate-800 bg-slate-900/60 p-3" data-testid="coupon-report">
      <summary className="cursor-pointer text-xs font-semibold text-slate-200">Kupon karnesi{!open && <span className="font-normal text-slate-400"> · {k} / {BONUS_MAX}{chance != null && ` · ${percent(chance)}`}</span>}</summary>
      <dl className="mt-2 space-y-1 text-xs">
        <Row label="Farklı artı top" testId="report-distinct">{k} / {BONUS_MAX}</Row>
        <Row label="Eksik artı toplar" testId="report-missing">{missing.length ? missing.join(", ") : "Yok"}</Row>
        {balance && <Row label="Artı top dengesi" testId="report-balance">{isBalanced(columns) ? "Dengeli" : "Dengeli değil"}</Row>}
        <Row label="En az bir ikramiye ihtimali" testId="report-chance">
          {chance != null ? percent(chance) : ready ? failed : "Hesaplanıyor"}
        </Row>
        <Row label="En az bir kolonda 3+ ana sayı" testId="report-p3">{!ready ? "Hesaplanıyor" : p3 != null ? percent(p3) : failed}</Row>
        {columns.length === 20 && <p data-testid="report-p3-random" className="text-[11px] text-slate-500 text-right">rastgele 20 kolon ortalaması: yaklaşık {RANDOM_20}</p>}
        <Row label="Sayıların kullanımı (en az - en çok)" testId="report-usage">{dist.min} - {dist.max}</Row>
        <Row label="İki kolonda en çok ortak sayı" testId="report-shared">{columns.length > 1 ? dist.shared : "Tek kolon"}</Row>
        <Row label="Toplam maliyet" testId="report-cost">{cost != null ? money(cost) : <><span className="font-normal text-slate-400">{columns.length} × {money(price)} = </span>{money(columns.length * price)}</>}</Row>
      </dl>
      <p className="mt-2 text-[11px] leading-relaxed text-slate-500">Bu oran en küçük ikramiyeleri de kapsar, kâr anlamına gelmez. 5+1 ihtimalini artırmaz.</p>
      <p className="mt-1 text-[11px] leading-relaxed text-slate-500">Optimize etmek kolon başına ortalama kazancı ve 5+1 ihtimalini artırmaz.</p>
    </details>
  );
};
