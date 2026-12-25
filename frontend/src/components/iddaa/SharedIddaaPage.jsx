import { useEffect, useState } from "react";
import "@/App.css";
import { Toaster } from "sonner";
import { Eye, Layers, Link2Off, Loader2 } from "lucide-react";
import { sharedIddaaApi } from "@/lib/api";
import { useTheme } from "@/lib/theme";
import ThemeToggle from "@/components/ThemeToggle";
import { ExportRow, SlipBody, StateBadge } from "@/components/iddaa/IddaaSlip";

// ?iddaa=<bağlantı>: giriş gerektirmeyen salt okunur iddaa kuponu; sonuç girildikçe sonuç kuponuna dönüşür
const SharedIddaaPage = ({ token }) => {
  const [coupon, setCoupon] = useState(undefined); // undefined: yükleniyor, null: yok
  const { theme, toggle } = useTheme();
  const path = `/${encodeURIComponent(token)}`;

  useEffect(() => {
    document.title = "Paylaşılan İddaa Kuponu · Kolon Havuzu";
    sharedIddaaApi.get(`/${encodeURIComponent(token)}`).then(({ data }) => setCoupon(data)).catch(() => setCoupon(null));
  }, [token]);

  const result = coupon?.settled > 0;
  return (
    <div className="app-bg min-h-screen text-slate-200">
      <Toaster theme={theme} position="top-right" richColors />
      <header className="sticky top-0 z-30 glass border-b border-slate-800/80">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <a href="/" className="flex items-center gap-3 min-w-0">
            <span className="p-2 rounded-lg bg-amber-500 text-ink shrink-0"><Layers className="h-5 w-5" /></span>
            <span className="font-display font-black tracking-tight text-slate-50 truncate">Kolon Havuzu</span>
          </a>
          <ThemeToggle theme={theme} onToggle={toggle} />
        </div>
      </header>
      <main className="max-w-3xl mx-auto px-4 sm:px-6 pb-20" data-testid="shared-iddaa-page">
        {coupon === undefined ? (
          <div className="flex justify-center py-24"><Loader2 className="h-8 w-8 animate-spin text-amber-400" /></div>
        ) : !coupon ? (
          <section className="panel mt-10 p-8 text-center" data-testid="shared-iddaa-missing">
            <Link2Off className="h-8 w-8 mx-auto text-slate-400" />
            <p className="mt-4 font-display text-2xl font-bold text-slate-100">Kupon bulunamadı</p>
            <p className="mt-2 text-sm text-slate-400">Bağlantı hatalı olabilir ya da kupon sahibi paylaşımı kaldırmış olabilir.</p>
          </section>
        ) : (
          <>
            <section className="rise pt-8 sm:pt-12">
              <p className="text-[11px] font-semibold uppercase tracking-[0.25em] text-amber-400/90">{result ? "İddaa Sonuç Kuponu" : "İddaa Kuponu"}</p>
              <h1 data-testid="shared-iddaa-name" className="font-display text-3xl sm:text-4xl font-black tracking-tight text-slate-50 mt-2 break-words">{coupon.name}</h1>
              <div className="flex flex-wrap items-center gap-2 mt-3 text-sm text-slate-400">
                <StateBadge state={coupon.status} coupon /> {coupon.selections.length} maç{result && ` · ${coupon.settled} sonuçlandı, ${coupon.won} tuttu`}
              </div>
            </section>
            <section className="panel mt-6 p-4 sm:p-6"><SlipBody coupon={coupon} result={result} /></section>
            <section className="panel mt-4 p-4 space-y-3">
              <ExportRow api={sharedIddaaApi} path={`${path}/export`} name={coupon.name} result={false} testId="shared-iddaa-export" />
              {result && <ExportRow api={sharedIddaaApi} path={`${path}/export`} name={coupon.name} result testId="shared-iddaa-result-export" />}
            </section>
            <p className="flex items-center justify-center gap-1.5 text-center text-xs text-slate-500 mt-8"><Eye className="h-3.5 w-3.5 shrink-0" />Salt okunur paylaşım. Tahmin amaçlıdır; oynanmış ya da resmî bir kupon değildir.</p>
          </>
        )}
      </main>
    </div>
  );
};

export default SharedIddaaPage;
