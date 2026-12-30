import { Info, PauseCircle } from "lucide-react";
import { useCoupon } from "@/context/CouponContext";

export const SupportNote = ({ className = "" }) => (
  <p data-testid="support-note" className={`text-sm leading-relaxed text-slate-300 ${className}`}>
    Oyun oynamak sizi zorluyorsa <a href="tel:115" className="font-semibold text-amber-300 underline underline-offset-2 whitespace-nowrap">YEDAM 115</a> Danışma Hattı'ndan ücretsiz destek alabilirsiniz.
  </p>
);

// Mola ya da dolan limit yüzünden kapalı olan işlemin açıklaması. kind: "create" (kupon) | "ids" (ID üretme)
export const BlockNotice = ({ kind = "create", className = "" }) => {
  const { guard } = useCoupon();
  const text = guard?.[`${kind}_block`];
  if (!text) return null;
  return (
    <p role="status" data-testid={`block-${kind}`} className={`flex gap-2 rounded-xl border border-slate-700 bg-slate-900/60 p-3 text-sm leading-relaxed text-slate-200 ${className}`}>
      <PauseCircle className="h-4 w-4 mt-0.5 shrink-0 text-amber-400" /> <span>{text}</span>
    </p>
  );
};

// Sakin bilgi notları; her birinde destek hattı bilgisi vardır
export const SpendingNotices = () => {
  const { guard } = useCoupon();
  return (guard?.notices || []).map((n) => (
    <section key={n.kind} data-testid={`notice-${n.kind}`} className="flex gap-3 rounded-2xl border border-slate-700 bg-slate-900/60 p-4 sm:p-5">
      <Info className="h-5 w-5 shrink-0 text-blue-400" />
      <div className="space-y-2"><p className="text-sm leading-relaxed text-slate-100">{n.text}</p><SupportNote /></div>
    </section>
  ));
};
