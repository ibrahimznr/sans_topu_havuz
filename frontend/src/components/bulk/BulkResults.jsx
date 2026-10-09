import { useState } from "react";
import { ListChecks, Copy, FileSpreadsheet, Trash2, X, Loader2, ChevronLeft, ChevronRight, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import api, { fmt, downloadBlob } from "@/lib/api";
import { Panel, Label } from "@/components/Panel";
import { ComboBalls, Ball } from "@/components/Ball";

const PAGE = 100;

const TopNumbers = ({ freq }) => {
  const top = freq.map((c, i) => ({ n: i + 1, c })).filter((r) => r.c).sort((a, b) => b.c - a.c || a.n - b.n).slice(0, 8);
  if (!top.length) return null;
  return (
    <div data-testid="bulk-top-numbers" className="flex flex-wrap items-center gap-3">
      <Label>Listede en sık geçen sayılar</Label>
      {top.map((r) => (
        <span key={r.n} className="inline-flex items-center gap-1.5 text-xs text-slate-400 font-mono">
          <Ball n={r.n} size="sm" /> ×{r.c}
        </span>
      ))}
    </div>
  );
};

const BulkResults = ({ ids, result, loading, onRemove, onClear }) => {
  const [page, setPage] = useState(0);
  const [exporting, setExporting] = useState(false);
  const rows = result?.results || [];
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const p = Math.min(page, pages - 1);

  const copy = async () => {
    await navigator.clipboard.writeText(rows.map((r) => `${r.index}\t${r.formatted}`).join("\n"));
    toast.success(`${fmt(rows.length)} satır kopyalandı`);
  };
  const exportExcel = async () => {
    setExporting(true);
    try {
      const { data } = await api.post("/bulk-lookup/export-excel", { ids }, { responseType: "blob" });
      downloadBlob(data, `toplu_id_sorgu_${rows.length}.xlsx`);
      toast.success("Excel dosyası indirildi");
    } catch {
      toast.error("Excel indirme hatası");
    } finally {
      setExporting(false);
    }
  };
  const clear = () => window.confirm("Sorgu listesi temizlensin mi?") && onClear();

  const action = (
    <div className="flex flex-wrap gap-2">
      <button data-testid="bulk-copy-button" onClick={copy} disabled={!rows.length} className="btn btn-ghost"><Copy className="h-4 w-4" /> Kopyala</button>
      <button data-testid="bulk-excel-button" onClick={exportExcel} disabled={!rows.length || exporting} className="btn btn-primary">
        {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />} Excel'e Aktar
      </button>
      <button data-testid="bulk-clear-button" onClick={clear} disabled={!ids.length} className="btn btn-danger"><Trash2 className="h-4 w-4" /></button>
    </div>
  );

  return (
    <Panel testId="bulk-results-section" title="Eşleşen Kolonlar" icon={ListChecks} action={action} delay={160}
      desc={<span data-testid="bulk-results-summary">{fmt(ids.length)} ID sorgulandı · {fmt(result?.found_count || 0)} eşleşme{loading && " · güncelleniyor…"}</span>}>
      {!ids.length ? (
        <p data-testid="bulk-results-empty" className="text-sm text-slate-500 text-center py-8">Henüz ID eklenmedi</p>
      ) : (
        <div className="space-y-5">
          {!!result?.not_found?.length && (
            <div data-testid="bulk-not-found" className="flex flex-wrap items-center gap-2 text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-2">
              <AlertTriangle className="h-4 w-4" /> Havuzda olmayan ID'ler:
              {result.not_found.slice(0, 30).map((i) => (
                <button key={i} onClick={() => onRemove(i)} className="font-mono inline-flex items-center gap-1 hover:text-amber-100">{i}<X className="h-3 w-3" /></button>
              ))}
              {result.not_found.length > 30 && <span>+{result.not_found.length - 30}</span>}
            </div>
          )}
          {result && <TopNumbers freq={result.main_freq} />}
          <div className="overflow-x-auto">
            <table data-testid="bulk-results-table" className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-[0.15em] text-slate-500 border-b border-slate-800">
                  <th className="py-3 pr-4 font-semibold">#</th>
                  <th className="py-3 pr-4 font-semibold">ID</th>
                  <th className="py-3 pr-4 font-semibold">Kolon</th>
                  <th className="py-3 pr-4 font-semibold">Format</th>
                  <th className="py-3" />
                </tr>
              </thead>
              <tbody>
                {rows.slice(p * PAGE, (p + 1) * PAGE).map((r, k) => (
                  <tr key={r.index} data-testid={`bulk-row-${r.index}`} className="border-b border-slate-800/60 hover:bg-slate-800/30 transition-colors">
                    <td className="py-3 pr-4 font-mono text-slate-500">{p * PAGE + k + 1}</td>
                    <td className="py-3 pr-4 font-mono text-amber-300">#{fmt(r.index)}</td>
                    <td className="py-3 pr-4"><div className="min-w-max"><ComboBalls main={r.main_numbers} bonus={r.bonus_number} size="sm" /></div></td>
                    <td className="py-3 pr-4 font-mono text-slate-300 whitespace-nowrap">{r.formatted}</td>
                    <td className="py-3 text-right">
                      <button data-testid={`bulk-remove-${r.index}`} onClick={() => onRemove(r.index)} className="p-2 rounded-md text-slate-500 hover:text-rose-400" aria-label="Listeden çıkar"><X className="h-4 w-4" /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pages > 1 && (
            <div className="flex items-center justify-center gap-3 text-sm text-slate-400">
              <button data-testid="bulk-page-prev" onClick={() => setPage(p - 1)} disabled={p === 0} className="btn btn-ghost px-3"><ChevronLeft className="h-4 w-4" /></button>
              <span data-testid="bulk-page-indicator" className="font-mono">{p + 1} / {pages}</span>
              <button data-testid="bulk-page-next" onClick={() => setPage(p + 1)} disabled={p >= pages - 1} className="btn btn-ghost px-3"><ChevronRight className="h-4 w-4" /></button>
            </div>
          )}
        </div>
      )}
    </Panel>
  );
};

export default BulkResults;
