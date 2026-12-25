import { useState } from "react";
import { ChevronDown, Copy, Download, Link2Off, Loader2, Share2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { downloadBlob, iddaaApi, iddaaShareUrl } from "@/lib/api";
import { EXPORT_FORMATS, fileStem } from "@/context/CouponContext";
import { copyText } from "@/components/coupon/CouponDock";
import { confirmAction } from "@/components/ConfirmBar";
import { COUPON_STATES, STATES, fmtMoney, fmtOdd, fmtWhen } from "@/lib/iddaa";

export const StateBadge = ({ state, coupon = false, testId }) => {
  const s = (coupon ? COUPON_STATES : STATES)[state];
  return <span data-testid={testId} className={`inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold ${s.cls}`}>{s.label}</span>;
};

export const Score = ({ result }) => {
  if (!result) return <span className="text-slate-500">—</span>;
  if (result.void) return <span className="text-xs text-slate-400">Ert./İptal</span>;
  return (
    <span className="whitespace-nowrap">
      <b className="font-mono text-slate-50">{result.ft_home}-{result.ft_away}</b>
      {result.ht_home != null && <span className="ml-1.5 text-[11px] text-slate-500">İY {result.ht_home}-{result.ht_away}</span>}
    </span>
  );
};

// Kupon satırları + toplamlar; result: skor ve tuttu/tutmadı gösterilir
export const SlipBody = ({ coupon, result }) => {
  const win = !result ? coupon.potential_win : coupon.status === "lost" ? 0 : coupon.max_win;
  const totals = [
    ["Toplam oran", fmtOdd(result ? coupon.effective_odd : coupon.total_odd)],
    ...(coupon.stake ? [["Tutar", fmtMoney(coupon.stake)], [result && ["won", "lost"].includes(coupon.status) ? "Kazanç" : "Olası kazanç", fmtMoney(win)]] : []),
  ];
  return (
    <>
      <ul className="divide-y divide-slate-800" data-testid="iddaa-slip-rows">
        {coupon.selections.map((s, i) => (
          <li key={`${s.code}-${s.match_date}-${i}`} data-testid={`iddaa-slip-row-${i}`} className="py-2.5 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-100 break-words">{s.home} - {s.away}</p>
              <p className="text-[11px] text-slate-500 mt-0.5 break-words"><span className="font-mono">{s.code}</span> · {fmtWhen(s)}{s.league ? ` · ${s.league}` : ""}</p>
              <p className="text-xs text-slate-400 mt-1 break-words">{s.market_label}: <b className="text-amber-300">{s.pick}</b></p>
            </div>
            <div className="shrink-0 text-right space-y-1">
              <p className="font-mono text-sm font-bold text-slate-100">{fmtOdd(s.odd)}</p>
              {result && <p className="text-sm"><Score result={s.result} /></p>}
              {result && <StateBadge state={s.state} testId={`iddaa-slip-state-${i}`} />}
            </div>
          </li>
        ))}
      </ul>
      <dl className="mt-2 pt-3 border-t border-slate-700 flex flex-wrap gap-x-6 gap-y-2">
        {totals.map(([k, v]) => (
          <div key={k}><dt className="text-[11px] text-slate-500">{k}</dt><dd className="font-mono font-bold text-slate-50 break-all">{v}</dd></div>
        ))}
      </dl>
    </>
  );
};

export const ExportRow = ({ api, path, name, result, testId }) => {
  const [busy, setBusy] = useState(null);
  const run = async (format) => {
    setBusy(format);
    try {
      const { data } = await api.get(path, { params: { format, result }, responseType: "blob" });
      downloadBlob(data, `${fileStem(name)}${result ? "_sonuc" : ""}.${format}`);
    } catch {
      toast.error("Kupon indirilemedi");
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="flex flex-wrap items-center justify-between gap-2" data-testid={testId}>
      <span className="text-xs text-slate-400">{result ? "Sonuç kuponunu indir" : "Kuponu indir"}</span>
      <span className="inline-flex gap-1">
        {EXPORT_FORMATS.map((f) => (
          <button key={f} type="button" data-testid={`${testId}-${f}`} onClick={() => run(f)} disabled={!!busy} title={`${f.toUpperCase()} olarak indir`}
            className="inline-flex items-center gap-1 h-8 px-2.5 rounded-md border border-slate-700 bg-slate-900/70 text-[11px] font-semibold text-slate-300 hover:border-amber-500 hover:text-amber-300 disabled:opacity-40">
            {busy === f ? <Loader2 className="h-3 w-3 animate-spin" /> : <Download className="h-3 w-3" />}{f.toUpperCase()}
          </button>
        ))}
      </span>
    </div>
  );
};

const actionCls = "inline-flex items-center gap-1 h-8 px-2.5 rounded-md border border-slate-700 text-xs font-semibold text-slate-300 hover:border-amber-500 hover:text-amber-300";

// Kayıtlı kupon kartı: satırlar, dışa aktarma, paylaşım ve silme
export const CouponCard = ({ coupon: c, send, result = false }) => {
  const [open, setOpen] = useState(result);

  const copy = async (token) => {
    if (await copyText(iddaaShareUrl(token))) toast.success("Paylaşım bağlantısı kopyalandı");
    else toast.error("Bağlantı kopyalanamadı; elle seçip kopyalayın");
  };
  const share = async () => {
    const data = c.share_token ? c : await send("post", `/coupons/${c.id}/share`, undefined, { error: "Paylaşım bağlantısı oluşturulamadı" });
    if (data) copy(data.share_token);
  };
  const unshare = async () => {
    if (!(await confirmAction({ title: `"${c.name}" paylaşımı kaldırılsın mı?`, message: "Bağlantıyı alanlar kuponu artık göremez.", confirmText: "Paylaşımı Kaldır", tone: "warning" }))) return;
    send("delete", `/coupons/${c.id}/share`, undefined, { ok: "Paylaşım kaldırıldı", error: "Paylaşım kaldırılamadı" });
  };
  const remove = async () => {
    if (!(await confirmAction({ title: `"${c.name}" silinsin mi?`, message: "Kupon ve varsa paylaşım bağlantısı silinir; maçlar kalır.", confirmText: "Kuponu Sil" }))) return;
    send("delete", `/coupons/${c.id}`, undefined, { ok: "Kupon silindi", error: "Kupon silinemedi" });
  };

  return (
    <article data-testid={`iddaa-coupon-${c.id}`} className="rounded-xl border border-slate-800 bg-slate-950/40 p-4">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="w-full flex items-center gap-3 text-left">
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-slate-100 break-words">{c.name}</span>
          <span className="block text-xs text-slate-500 mt-0.5">
            {c.selections.length} maç · oran {fmtOdd(result ? c.effective_odd : c.total_odd)}{c.settled > 0 && ` · ${c.settled} sonuçlandı, ${c.won} tuttu`}
          </span>
        </span>
        <StateBadge state={c.status} coupon testId={`iddaa-coupon-state-${c.id}`} />
        <ChevronDown className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="mt-3 pt-1 border-t border-slate-800">
          <SlipBody coupon={c} result={result} />
          <div className="mt-4 space-y-3">
            <ExportRow api={iddaaApi} path={`/coupons/${c.id}/export`} name={c.name} result={result} testId={`iddaa-export-${c.id}`} />
            {c.share_token && (
              <input readOnly value={iddaaShareUrl(c.share_token)} onFocus={(e) => e.target.select()} aria-label="Paylaşım bağlantısı" data-testid={`iddaa-share-url-${c.id}`}
                className="w-full h-8 px-2 rounded-md border border-slate-700 bg-slate-950 text-[11px] font-mono text-slate-300" />
            )}
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={share} data-testid={`iddaa-share-${c.id}`} className={actionCls}>
                {c.share_token ? <><Copy className="h-3.5 w-3.5" />Bağlantıyı kopyala</> : <><Share2 className="h-3.5 w-3.5" />Paylaş</>}
              </button>
              {c.share_token && <button type="button" onClick={unshare} data-testid={`iddaa-unshare-${c.id}`} className={actionCls}><Link2Off className="h-3.5 w-3.5" />Paylaşımı kaldır</button>}
              <button type="button" onClick={remove} data-testid={`iddaa-coupon-delete-${c.id}`} className={`${actionCls} hover:!border-rose-500 hover:!text-rose-300`}><Trash2 className="h-3.5 w-3.5" />Sil</button>
            </div>
          </div>
        </div>
      )}
    </article>
  );
};
