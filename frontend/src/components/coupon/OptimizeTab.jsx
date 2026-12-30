import { useEffect, useRef, useState } from "react";
import { AlertTriangle, ArrowLeft, Database, Loader2, RotateCw, WandSparkles } from "lucide-react";
import { toast } from "sonner";
import api, { couponApi, errorText, fmt } from "@/lib/api";
import { ComboBalls } from "@/components/Ball";
import { MAX_COLUMNS, columnKey, signature, useCoupon } from "@/context/CouponContext";
import { planOptimized } from "@/lib/bonus";
import { readIds } from "@/components/bulk/ids";
import { CouponReport } from "@/components/coupon/BonusPanel";

const Choice = ({ label, options, value, onChange, testId }) => (
  <div>
    <p className="text-xs font-semibold text-slate-400 mb-1.5">{label}</p>
    <div role="group" aria-label={label} className="flex gap-1 p-1 rounded-lg bg-slate-900/70 border border-slate-800 text-xs font-semibold">
      {options.map((o) => (
        <button key={o.value} type="button" data-testid={`${testId}-${o.value}`} aria-pressed={value === o.value} disabled={o.disabled} onClick={() => onChange(o.value)}
          className={`flex-1 rounded-md px-1.5 py-2 disabled:opacity-40 ${value === o.value ? "bg-amber-500 text-ink" : "text-slate-400 hover:text-slate-200"}`}>{o.label}</button>
      ))}
    </div>
  </div>
);

// Havuzdan aday alıp kupon önerir. Kupon yalnızca "Kupona Aktar" ile değişir.
const OptimizeTab = ({ onClose, onPool }) => {
  const { coupons, replaceColumns } = useCoupon();
  const current = coupons.sanstopu.columns;
  const full = current.length >= MAX_COLUMNS;
  const [count, setCount] = useState(String(MAX_COLUMNS));
  const [candidates, setCandidates] = useState(500);
  const [source, setSource] = useState("pool");
  const [avoidLow, setAvoidLow] = useState(true);
  const [mode, setMode] = useState(full ? "replace" : "fill");
  const [noPool, setNoPool] = useState(false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(null); // {columns, base, kept, candidates, asked}
  const alive = useRef(true);
  const [ids] = useState(() => readIds("sanstopu"));

  useEffect(() => {
    alive.current = true;
    api.get("/stats").then(({ data }) => { if (alive.current) setNoPool(!data.total_combinations); }).catch(() => {});
    return () => { alive.current = false; };
  }, []);

  const fill = current.length > 0 && mode === "fill" && !full;
  const n = Number(count);
  const need = fill ? n - current.length : n;
  const problem = !Number.isInteger(n) || n < 1 || n > MAX_COLUMNS ? `Kolon sayısı 1-${MAX_COLUMNS} arasında olmalı.`
    : need < 1 ? `Kuponda zaten ${current.length} kolon var. Tamamlamak için kolon sayısını artırın.`
      : source === "list" && ids.length < need ? `Toplu ID Sorgu listenizde ${ids.length} ID var, ${need} kolon seçmek için yeterli değil. Listeye ID ekleyin ya da kolon sayısını azaltın.`
        : null;

  const run = async () => {
    if (problem) return;
    setBusy(true);
    setError(null);
    const base = signature(current);
    try {
      const { data } = await couponApi.post("/optimize", {
        count: n, candidates, avoid_low: avoidLow, ids: source === "list" ? ids : null, fixed: fill ? current.map((c) => c.main_numbers) : [],
      });
      if (!alive.current) return;
      setPreview({ columns: planOptimized(current, data.columns, { fill, max: MAX_COLUMNS }), base, kept: fill ? current.length : 0, candidates: data.candidates, asked: candidates });
    } catch (err) {
      if (!alive.current) return;
      setPreview(null);
      if (err.response?.status === 409) setNoPool(true);
      else setError(errorText(err, "Kupon oluşturulamadı"));
    } finally {
      if (alive.current) setBusy(false);
    }
  };
  const stale = !!preview && preview.base !== signature(current); // önizleme açıkken kupon değişti
  const apply = () => {
    replaceColumns(preview.columns);
    toast.success(`${preview.columns.length - preview.kept} optimize kolon kupona aktarıldı`);
    onClose();
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col" data-testid="coupon-optimize">
      <div className="flex items-center gap-2 px-3 py-2 border-b border-slate-800">
        <button type="button" data-testid="optimize-back" disabled={busy} onClick={() => (preview ? setPreview(null) : onClose())} className="p-1.5 text-slate-400 hover:text-slate-100 disabled:opacity-40" aria-label={preview ? "Ayarlara dön" : "Kupona dön"}><ArrowLeft className="h-4 w-4" /></button>
        <p className="text-sm font-semibold text-slate-100">{preview ? "Optimize kupon önizlemesi" : "Optimize kupon oluştur"}</p>
      </div>
      {busy ? (
        <div className="flex-1 p-8 flex flex-col items-center justify-center gap-3 text-center" role="status" data-testid="optimize-busy">
          <Loader2 className="h-8 w-8 animate-spin text-amber-400" />
          <p className="text-sm text-slate-300">Kolonlar seçiliyor</p>
          <p className="text-xs text-slate-500">Birkaç saniye sürer.</p>
        </div>
      ) : noPool ? (
        <div className="flex-1 p-4 space-y-3" data-testid="optimize-no-pool">
          <p className="coupon-bubble coupon-bubble-in text-sm text-slate-300">Önce havuzu üretin. Kolonlar Şans Topu havuzundan seçilir.</p>
          <button type="button" data-testid="optimize-go-pool" onClick={onPool} className="btn btn-primary w-full justify-center"><Database className="h-4 w-4" /> Havuz sayfasına git</button>
        </div>
      ) : preview ? (
        <>
          <div className="flex-1 overflow-y-auto p-4 space-y-2.5" data-testid="optimize-preview">
            <p className="text-xs text-slate-400">{fmt(preview.candidates)} aday arasından {preview.columns.length - preview.kept} kolon seçildi{preview.kept ? `, mevcut ${preview.kept} kolon aynen kaldı` : ""}. Kuponunuz henüz değişmedi.</p>
            {preview.candidates < preview.asked && <p data-testid="optimize-few" className="flex gap-2 text-xs text-amber-300"><AlertTriangle className="h-4 w-4 shrink-0" /> {fmt(preview.asked)} aday istediniz, {fmt(preview.candidates)} uygun aday bulundu.</p>}
            <CouponReport columns={preview.columns} />
            {preview.columns.map((c, i) => (
              <div key={columnKey(c)} data-testid={`optimize-column-${i}`} className={`coupon-bubble flex items-center gap-2 ${i < preview.kept ? "" : "coupon-bubble-out"}`}>
                <span className="font-mono text-[11px] text-slate-500 w-5 shrink-0 text-right">{i + 1}</span>
                <div className="flex-1 min-w-0"><ComboBalls main={c.main_numbers} bonus={c.bonus_number} size="xs" /></div>
                {i < preview.kept && <span className="text-[10px] font-semibold text-slate-400">mevcut</span>}
              </div>
            ))}
          </div>
          <div className="border-t border-slate-800 p-3 bg-slate-950/60 space-y-2">
            {stale && <p data-testid="optimize-stale" className="text-xs text-amber-300">Kuponunuz bu sırada değişti. Yeniden deneyin.</p>}
            <button type="button" data-testid="optimize-apply" disabled={stale} onClick={apply} className="btn btn-primary w-full justify-center">Kupona Aktar</button>
            <div className="flex gap-2">
              <button type="button" data-testid="optimize-cancel" onClick={onClose} className="btn btn-ghost flex-1 justify-center">Vazgeç</button>
              <button type="button" data-testid="optimize-retry" disabled={!!problem} onClick={run} className="btn btn-ghost flex-1 justify-center !px-3"><RotateCw className="h-4 w-4" /> Yeniden Dene</button>
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            <p className="text-xs leading-relaxed text-slate-400">Ortak sayısı az, 1-34 sayılarını dengeli kullanan kolonları seçer. En az bir kolonda 3+ ana sayı tutma ihtimali yükselir, 5+1 ihtimali değişmez.</p>
            {current.length > 0 && (
              <div>
                <Choice label={`Kuponda ${current.length} kolon var. Ne yapılsın?`} testId="optimize-mode" value={fill ? "fill" : "replace"} onChange={setMode}
                  options={[{ value: "fill", label: "Boş yerleri tamamla", disabled: full }, { value: "replace", label: "Kuponu değiştir" }]} />
                <p className="mt-1.5 text-[11px] text-slate-500">{full ? "Kupon dolu; yalnızca değiştirilebilir." : fill ? "Mevcut kolonlar aynen kalır ve hesaba katılır." : "Mevcut kolonların yerine yenileri gelir."}</p>
              </div>
            )}
            <label className="block">
              <span className="block text-xs font-semibold text-slate-400 mb-1.5">{fill ? "Kolon sayısı (mevcutlar dahil toplam)" : "Kolon sayısı"}</span>
              <input data-testid="optimize-count" className="field w-full" type="number" inputMode="numeric" min={1} max={MAX_COLUMNS} value={count} onChange={(e) => setCount(e.target.value)} />
            </label>
            <Choice label="Aday sayısı" testId="optimize-candidates" value={candidates} onChange={setCandidates} options={[100, 500, 1000].map((v) => ({ value: v, label: fmt(v) }))} />
            <Choice label="Aday kaynağı" testId="optimize-source" value={source} onChange={setSource}
              options={[{ value: "pool", label: "Havuzdan rastgele" }, { value: "list", label: `Toplu ID Sorgu listem (${fmt(ids.length)})` }]} />
            <label className="flex items-start gap-3 text-sm text-slate-200 cursor-pointer">
              <input type="checkbox" data-testid="optimize-avoid-low" checked={avoidLow} onChange={(e) => setAvoidLow(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-amber-500" />
              <span>Tüm sayıları 31 ve altı olan kolonları azalt<span className="block text-[11px] text-slate-500 mt-0.5">Kazanma ihtimalini değiştirmez, ikramiyeyi paylaşma olasılığını azaltabilir.</span></span>
            </label>
          </div>
          <div className="border-t border-slate-800 p-3 bg-slate-950/60 space-y-2">
            {(problem || error) && <p role="alert" data-testid="optimize-problem" className="flex gap-2 text-xs text-amber-300"><AlertTriangle className="h-4 w-4 shrink-0" /> <span>{problem || error}</span></p>}
            <button type="button" data-testid="optimize-run" disabled={!!problem} onClick={run} className="btn btn-primary w-full justify-center"><WandSparkles className="h-4 w-4" /> Kolonları Seç</button>
          </div>
        </>
      )}
    </div>
  );
};

export default OptimizeTab;
