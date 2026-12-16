import { useState } from "react";
import { Loader2, Download } from "lucide-react";
import { useCoupon, EXPORT_FORMATS } from "@/context/CouponContext";

const ExportButtons = ({ coupon = null, resultDrawId = null, disabled, onNeedAuth, testId }) => {
  const { user, exportCoupon } = useCoupon();
  const [busy, setBusy] = useState(null);
  const run = async (format) => {
    if (!user) return onNeedAuth?.();
    setBusy(format);
    await exportCoupon(format, coupon, resultDrawId);
    setBusy(null);
  };
  return (
    <div data-testid={testId} className="inline-flex items-center gap-1">
      {EXPORT_FORMATS.map((f) => (
        <button key={f} type="button" data-testid={`${testId}-${f}`} onClick={() => run(f)} disabled={disabled || !!busy}
          title={`${f.toUpperCase()} olarak indir`}
          className="inline-flex items-center gap-1 h-7 px-2 rounded-md border border-slate-700 bg-slate-900/70 text-[11px] font-semibold text-slate-300 hover:border-amber-500 hover:text-amber-300 disabled:opacity-40 disabled:pointer-events-none">
          {busy === f ? <Loader2 className="h-3 w-3 animate-spin" /> : <Download className="h-3 w-3" />}{f.toUpperCase()}
        </button>
      ))}
    </div>
  );
};

export default ExportButtons;
