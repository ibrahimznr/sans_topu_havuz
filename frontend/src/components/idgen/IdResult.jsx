import { useState } from "react";
import { ListOrdered, Copy, FileSpreadsheet, Loader2, ChevronLeft, ChevronRight, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { idApi, fmt, downloadBlob } from "@/lib/api";
import { Panel } from "@/components/Panel";
import MeanSummary from "@/components/idgen/MeanSummary";

const PAGE = 500;

const copyText = async (text, msg) => {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(msg);
  } catch {
    toast.error("Kopyalanamadı");
  }
};

const IdResult = ({ result }) => {
  const [page, setPage] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [shownId, setShownId] = useState(result.id);
  if (shownId !== result.id) { setShownId(result.id); setPage(0); }

  const { ids } = result;
  const pages = Math.ceil(ids.length / PAGE);
  const slice = ids.slice(page * PAGE, page * PAGE + PAGE);

  const exportExcel = async () => {
    setExporting(true);
    try {
      const { data } = await idApi.get(`/batches/${result.id}/export-excel`, { responseType: "blob" });
      downloadBlob(data, `id_listesi_${ids.length}.xlsx`);
      toast.success("Excel dosyası indirildi");
    } catch {
      toast.error("Excel indirme hatası");
    } finally {
      setExporting(false);
    }
  };

  const actions = (
    <div className="flex flex-wrap gap-2">
      <button data-testid="id-copy-all-button" onClick={() => copyText(ids.join("\n"), `${fmt(ids.length)} ID kopyalandı`)} className="btn btn-ghost"><Copy className="h-4 w-4" /> Tümünü Kopyala</button>
      <button data-testid="id-excel-export-button" onClick={exportExcel} disabled={exporting} className="btn btn-primary">
        {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />} Excel'e Aktar
      </button>
    </div>
  );

  return (
    <Panel testId="id-result-section" title="Üretilen ID Listesi" desc={`${fmt(ids.length)} benzersiz tam sayı · MongoDB'ye kaydedildi`} icon={ListOrdered} action={actions}>
      {result.warning && (
        <div data-testid="id-result-warning" className="flex items-start gap-2 text-sm text-amber-200 bg-amber-500/10 border border-amber-500/30 rounded-xl px-4 py-3 mb-5">
          <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" /> {result.warning}
        </div>
      )}
      <div data-testid="id-list" className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-8 lg:grid-cols-10 gap-1.5 max-h-[420px] overflow-y-auto pr-1">
        {slice.map((v, i) => (
          <button key={page * PAGE + i} data-testid={`id-item-${page * PAGE + i}`} onClick={() => copyText(String(v), `Kopyalandı: ${v}`)}
            className="id-chip font-mono text-xs sm:text-sm tabular-nums" title={`#${page * PAGE + i + 1}`}>
            {v}
          </button>
        ))}
      </div>
      {pages > 1 && (
        <div className="flex items-center justify-between mt-4 text-sm text-slate-400">
          <button data-testid="id-page-prev" onClick={() => setPage((p) => p - 1)} disabled={page === 0} className="btn btn-ghost"><ChevronLeft className="h-4 w-4" /></button>
          <span data-testid="id-page-indicator" className="font-mono">{page + 1} / {pages} · {fmt(page * PAGE + 1)}–{fmt(Math.min((page + 1) * PAGE, ids.length))}</span>
          <button data-testid="id-page-next" onClick={() => setPage((p) => p + 1)} disabled={page >= pages - 1} className="btn btn-ghost"><ChevronRight className="h-4 w-4" /></button>
        </div>
      )}
      <MeanSummary result={result} />
    </Panel>
  );
};

export default IdResult;
