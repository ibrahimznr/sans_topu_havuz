import { useState } from "react";
import { ArrowLeft, Loader2, Lock } from "lucide-react";
import { useCoupon } from "@/context/CouponContext";
import { useSite } from "@/context/SiteContext";
import { gameOf } from "@/lib/games";
import { money, moneyInput, parseMoney } from "@/lib/money";
import { FILLS_TEXT, fillsLimit } from "@/lib/plays";
import { fmtDay, useDraws } from "@/components/coupon/ResultTab";
import { CouponReport } from "@/components/coupon/BonusPanel";

// Kayıtlı taslakları "oynandı" yapar: harcama yazılır, kolonlar kilitlenir
const PlayPanel = ({ coupons, onClose }) => {
  const { markPlayed, guard, coupons: opened } = useCoupon();
  const { settings } = useSite();
  const game = gameOf(coupons[0].game);
  const price = game.id === "sanstopu" ? settings.sanstopu_column_price ?? 15 : null;
  // Tarih kullanıcıya sorulur; yalnızca Sonuç sekmesinde bu kupon için tarih seçildiyse o önerilir
  const [date, setDate] = useState(() => coupons.map((c) => (opened[game.id].id === c.id ? opened[game.id].drawDate : null)).find(Boolean) || "");
  const { draws, error } = useDraws(game);
  const known = !!date && draws?.some((d) => d.draw_date === date);
  const [paid, setPaid] = useState(() => Object.fromEntries(coupons.map((c) => [c.id, price ? moneyInput(c.columns.length * price) : ""])));
  const [group, setGroup] = useState(coupons.length > 1);
  const [groupName, setGroupName] = useState("");
  const [busy, setBusy] = useState(false);
  const amounts = coupons.map((c) => parseMoney(paid[c.id]));
  const bad = amounts.some((a) => a == null || Number.isNaN(a));
  const total = bad ? null : amounts.reduce((s, a) => s + a, 0);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    const ok = await markPlayed({ items: coupons.map((c, i) => ({ coupon_id: c.id, paid: amounts[i] })), date, group: group && coupons.length > 1, group_name: groupName.trim() || null });
    setBusy(false);
    if (ok) onClose();
  };

  return (
    <form onSubmit={submit} className="flex-1 min-h-0 flex flex-col" data-testid="play-panel">
      <div className="flex items-center gap-2 px-3 py-2 border-b border-slate-800">
        <button type="button" onClick={onClose} className="p-1.5 text-slate-400 hover:text-slate-100" aria-label="Taslaklara dön"><ArrowLeft className="h-4 w-4" /></button>
        <p className="text-sm font-semibold text-slate-100">Oynandı olarak işaretle</p>
      </div>
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div><p className="text-xs font-semibold text-slate-400 mb-1.5">Oyun</p><p className="py-2.5 text-sm font-semibold text-slate-100">{game.label}</p></div>
          <label className="min-w-0"><span className="block text-xs font-semibold text-slate-400 mb-1.5">Kuponun çekiliş tarihi</span>
            <input data-testid="play-date" type="date" required value={date} onChange={(e) => setDate(e.target.value)} className="field w-full !px-2 text-sm" /></label>
        </div>
        <p data-testid="play-date-info" className={`text-xs leading-relaxed ${date ? "text-slate-400" : "text-amber-300"}`}>
          {!date ? `Biletin üzerindeki çekiliş tarihini seçin${coupons.length > 1 ? "; seçilen bütün kuponlara yazılır" : ""}.`
            : !draws || error ? "Sonuç bu tarihin çekilişine göre gösterilir."
              : known ? `${fmtDay(date)} çekilişi kayıtlı. Sonuç bu çekilişe göre gösterilir.`
                : `${fmtDay(date)} için kayıtlı ${game.label} çekilişi yok. Girildiğinde sonuç o çekilişe göre gösterilir.`}
        </p>
        <ul className="divide-y divide-slate-800">
          {coupons.map((c) => (
            <li key={c.id} className="py-2.5 flex items-center justify-between gap-3">
              <div className="min-w-0"><p className="text-sm font-semibold text-slate-100 break-words">{c.name}</p><p className="text-[11px] text-slate-500">{c.columns.length} kolon{price ? ` × ${money(price)}` : ""}</p></div>
              <label className="shrink-0 w-28"><span className="block text-[11px] text-slate-500 mb-1">Ödenen (TL)</span>
                <input data-testid={`play-paid-${c.id}`} inputMode="decimal" autoComplete="off" required value={paid[c.id]} onChange={(e) => setPaid((p) => ({ ...p, [c.id]: e.target.value }))} className="field w-full !px-2 !py-1.5 text-sm" /></label>
            </li>
          ))}
        </ul>
        {coupons.length > 1 && (
          <div className="space-y-3">
            <label className="flex items-start gap-3 text-sm text-slate-200 cursor-pointer">
              <input type="checkbox" data-testid="play-group" checked={group} onChange={(e) => setGroup(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-amber-500" />
              <span>Tek grup yap<span className="block text-[11px] text-slate-500 mt-0.5">Karne ve artı top dengesi bütün kuponlar için birlikte hesaplanır.</span></span>
            </label>
            {group && <input data-testid="play-group-name" value={groupName} onChange={(e) => setGroupName(e.target.value)} maxLength={80} placeholder="Grup adı (isteğe bağlı)" className="field w-full text-sm" />}
            {group && !!game.bonusMax && <CouponReport columns={coupons.flatMap((c) => c.columns)} cost={total} balance />}
          </div>
        )}
        <p className="flex gap-2 text-xs leading-relaxed text-slate-400"><Lock className="h-4 w-4 shrink-0" /> Harcama Günlüğüm'e yazılır ve kolonlar kilitlenir. İşareti daha sonra geri alabilirsiniz.</p>
      </div>
      <div className="border-t border-slate-800 p-3 bg-slate-950/60 space-y-2">
        <p className="flex justify-between text-sm text-slate-300"><span>Toplam</span><b data-testid="play-total" className="text-slate-50">{total == null ? "Tutarı girin" : money(total)}</b></p>
        {fillsLimit(guard, date, total) && <p data-testid="play-fills" className="text-xs text-amber-300">{FILLS_TEXT}</p>}
        <button type="submit" data-testid="play-submit" disabled={busy || bad || !date} className="btn btn-primary w-full justify-center">{busy && <Loader2 className="h-4 w-4 animate-spin" />} Oynandı Olarak İşaretle</button>
      </div>
    </form>
  );
};

export default PlayPanel;
