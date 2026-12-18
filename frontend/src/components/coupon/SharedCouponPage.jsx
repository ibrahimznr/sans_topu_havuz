import { useEffect, useState } from "react";
import "@/App.css";
import { Toaster, toast } from "sonner";
import { Layers, Download, Eye, Loader2, Trophy, ArrowRight, Link2Off } from "lucide-react";
import { sharedApi, downloadBlob } from "@/lib/api";
import { Ball } from "@/components/Ball";
import { columnKey, EXPORT_FORMATS, fileStem } from "@/context/CouponContext";
import { fmtDay, Num } from "@/components/coupon/ResultTab";
import { gameOf, evaluateColumn, bestKey } from "@/lib/games";
import { useTheme } from "@/lib/theme";
import ThemeToggle from "@/components/ThemeToggle";

const fmtDate = (iso) => new Date(iso).toLocaleString("tr-TR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

const DownloadButtons = ({ token, name, draw, testId }) => {
  const [busy, setBusy] = useState(null);
  const run = async (format) => {
    setBusy(format);
    try {
      const path = draw ? `/${encodeURIComponent(token)}/result-export` : `/${encodeURIComponent(token)}/export`;
      const params = draw ? { format, draw_id: draw.id } : { format };
      const { data } = await sharedApi.get(path, { params, responseType: "blob" });
      downloadBlob(data, `${fileStem(name)}${draw ? "_sonuc" : ""}.${format}`);
    } catch {
      toast.error("İndirilemedi");
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="inline-flex items-center gap-1" data-testid={testId}>
      {EXPORT_FORMATS.map((f) => (
        <button key={f} type="button" data-testid={`${testId}-${f}`} onClick={() => run(f)} disabled={!!busy} title={`${f.toUpperCase()} olarak indir`}
          className="inline-flex items-center gap-1 h-8 px-2.5 rounded-md border border-slate-700 bg-slate-900/70 text-xs font-semibold text-slate-300 hover:border-amber-500 hover:text-amber-300 disabled:opacity-40">
          {busy === f ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}{f.toUpperCase()}
        </button>
      ))}
    </div>
  );
};

// Paylaşım bağlantısıyla açılan salt okunur kupon sayfası (giriş gerekmez, değiştirme yok)
const SharedCouponPage = ({ token }) => {
  const [coupon, setCoupon] = useState(undefined); // undefined: yükleniyor, null: yok
  const [draw, setDraw] = useState(null);
  const { theme, toggle: toggleTheme } = useTheme();

  useEffect(() => {
    document.title = "Paylaşılan Kupon · Kolon Havuzu";
    sharedApi.get(`/${encodeURIComponent(token)}`).then(({ data }) => {
      setCoupon(data);
      // Kuponun oyununun son çekilişi
      gameOf(data.game).drawApi.get("/latest").then((r) => setDraw(r.data)).catch(() => setDraw(null));
    }).catch(() => setCoupon(null));
  }, [token]);

  const game = gameOf(coupon?.game);
  const results = coupon && draw ? coupon.columns.map((c) => ({ c, r: evaluateColumn(game, c, draw) })) : null;
  const winners = results ? results.filter((x) => x.r.winning) : [];
  const best = bestKey(game, winners.map((x) => x.r.key));

  return (
    <div className="app-bg min-h-screen text-slate-200">
      <Toaster theme={theme} position="top-right" richColors />
      <header className="sticky top-0 z-30 glass border-b border-slate-800/80">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <a href="/" className="flex items-center gap-3 min-w-0">
            <span className="p-2 rounded-lg bg-amber-500 text-ink shrink-0"><Layers className="h-5 w-5" /></span>
            <span className="min-w-0">
              <span className="block font-display font-black tracking-tight text-slate-50 truncate">Kolon Havuzu</span>
              <span className="block text-[11px] text-slate-400 truncate">Paylaşılan kupon</span>
            </span>
          </a>
          <div className="flex items-center gap-2">
          <span data-testid="shared-readonly-badge" className="inline-flex items-center gap-1.5 text-xs text-slate-300 bg-slate-800/70 border border-slate-700 rounded-full px-3 py-1">
            <Eye className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Salt okunur</span>
          </span>
          <ThemeToggle theme={theme} onToggle={toggleTheme} />
          </div>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 sm:px-6 pb-20" data-testid="shared-coupon-page">
        {coupon === undefined ? (
          <div className="flex justify-center py-24"><Loader2 className="h-8 w-8 animate-spin text-amber-400" /></div>
        ) : !coupon ? (
          <section className="panel mt-10 p-8 sm:p-12 text-center" data-testid="shared-coupon-missing">
            <div className="inline-flex p-4 rounded-2xl bg-slate-800/70 border border-slate-700 text-slate-400"><Link2Off className="h-8 w-8" /></div>
            <p className="mt-5 font-display text-2xl font-bold text-slate-100">Kupon bulunamadı</p>
            <p className="mt-2 text-sm text-slate-400 max-w-md mx-auto">Bağlantı hatalı olabilir ya da kupon sahibi paylaşımı kaldırmış olabilir.</p>
            <a href="/" className="btn btn-primary mt-6 inline-flex">Uygulamaya git <ArrowRight className="h-4 w-4" /></a>
          </section>
        ) : (
          <>
            <section className="rise pt-8 sm:pt-12">
              <p className="text-[11px] font-semibold uppercase tracking-[0.25em] text-amber-400/90" data-testid="shared-coupon-game">Paylaşılan {game.label} Kuponu</p>
              <h1 data-testid="shared-coupon-name" className="font-display text-3xl sm:text-4xl font-black tracking-tight text-slate-50 mt-2 break-words">{coupon.name}</h1>
              <p className="text-sm text-slate-400 mt-2">{coupon.columns.length} kolon · Son güncelleme {fmtDate(coupon.updated_at)}</p>
            </section>

            {draw && (
              <section className="panel mt-6 p-4 sm:p-5 text-center" data-testid="shared-coupon-draw">
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-400">Son {game.label} Çekilişi · {fmtDay(draw.draw_date)}</p>
                <div className="flex items-center justify-center gap-1.5 sm:gap-2 mt-3 flex-wrap">
                  {draw.main_numbers.map((n) => <Ball key={n} n={n} size="sm" />)}
                  {game.bonusMax && <><span className="text-slate-500 font-mono">+</span><Ball n={draw.bonus_number} bonus size="sm" /></>}
                </div>
                <div data-testid="shared-coupon-summary" className={`mt-4 inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs ${winners.length ? "bg-emerald-500/10 border border-emerald-500/30 text-emerald-200" : "bg-slate-800/50 border border-slate-700 text-slate-300"}`}>
                  <Trophy className="h-4 w-4 shrink-0" />
                  {winners.length
                    ? <span><b>{winners.length}</b> kolon ikramiye kategorisinde · en iyi <b className="font-mono">{best}{game.bonusMax ? "" : " bilen"}</b></span>
                    : <span>Bu kuponda ikramiye kategorisine giren kolon yok.</span>}
                </div>
              </section>
            )}

            <section className="panel mt-4 p-3 sm:p-4">
              <div className="space-y-1" data-testid="shared-coupon-columns">
                {coupon.columns.map((c, i) => {
                  const r = results?.[i]?.r;
                  return (
                    <div key={columnKey(c)} data-testid={`shared-coupon-row-${i}`} className={`flex items-center gap-2 rounded-lg px-2 py-1.5 ${r?.winning ? "bg-emerald-500/[0.07]" : ""}`}>
                      <span className="font-mono text-[11px] text-slate-500 w-5 text-right shrink-0">{i + 1}</span>
                      <div className="flex items-center gap-1 flex-1 min-w-0">
                        {c.main_numbers.map((n) => (draw ? <Num key={n} n={n} hit={draw.main_numbers.includes(n)} /> : <Ball key={n} n={n} size="xs" />))}
                        {c.bonus_number != null && <span className="w-1.5" />}
                        {c.bonus_number != null && (draw ? <Num n={c.bonus_number} hit={r.bonusHit} bonus /> : <Ball n={c.bonus_number} bonus size="xs" />)}
                      </div>
                      {r && (
                        <span className={`font-mono text-[11px] font-bold px-1.5 py-0.5 rounded shrink-0 ${r.winning ? "bg-emerald-500 text-ink" : "text-slate-500"}`}>{r.key}</span>
                      )}
                    </div>
                  );
                })}
              </div>
              {draw && <p className="text-[10px] text-slate-500 leading-relaxed px-1 mt-3">Dolu toplar son çekilişte çıkan sayılardır. Sağdaki değer {game.bonusMax ? "ana sayı + artı top isabetidir" : "tutan sayı adedidir"}; yeşil olanlar ikramiye kategorisidir ({game.winningText}).</p>}
            </section>

            <section className="panel mt-4 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm text-slate-300">Kuponu indir</span>
                <DownloadButtons token={token} name={coupon.name} testId="shared-export" />
              </div>
              {draw && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-800">
                  <span className="text-sm text-slate-300">Sonucu indir</span>
                  <DownloadButtons token={token} name={coupon.name} draw={draw} testId="shared-result-export" />
                </div>
              )}
            </section>

            <p className="text-center text-xs text-slate-500 mt-8">
              Bu kupon salt okunur paylaşıldı; yalnızca sahibi değiştirebilir. <a href="/" className="text-amber-400 hover:text-amber-300">Kolon Havuzu'na git</a>
            </p>
          </>
        )}
      </main>
    </div>
  );
};

export default SharedCouponPage;
