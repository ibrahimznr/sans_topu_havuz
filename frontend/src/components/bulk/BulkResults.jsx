import { useEffect, useMemo, useState } from "react";
import { ListChecks, Copy, FileSpreadsheet, Trash2, X, Loader2, ChevronLeft, ChevronRight, AlertTriangle, Ticket } from "lucide-react";
import { toast } from "sonner";
import { fmt, downloadBlob } from "@/lib/api";
import { Panel, Label } from "@/components/Panel";
import { ComboBalls, Ball } from "@/components/Ball";
import { useCoupon, toColumn } from "@/context/CouponContext";
import { confirmAction } from "@/components/ConfirmBar";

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

const BulkResults = ({ game, ids, result, loading, onRemove, onClear }) => {
  const [page, setPage] = useState(0);
  const [exporting, setExporting] = useState(false);
  const rows = useMemo(() => result?.results || [], [result]);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const p = Math.min(page, pages - 1);
  const { addColumns } = useCoupon();
  const [selected, setSelected] = useState(() => new Set());
  const pageRows = rows.slice(p * PAGE, (p + 1) * PAGE);

  // Listeden çıkan ID'ler seçimden de düşer
  useEffect(() => {
    setSelected((sel) => {
      const present = new Set(rows.map((r) => r.index));
      const next = new Set([...sel].filter((i) => present.has(i)));
      return next.size === sel.size ? sel : next;
    });
  }, [rows]);

  const toggle = (idx) => setSelected((sel) => {
    const next = new Set(sel);
    next.has(idx) ? next.delete(idx) : next.add(idx);
    return next;
  });
  const pageAllSelected = pageRows.length > 0 && pageRows.every((r) => selected.has(r.index));
  const togglePage = () => setSelected((sel) => {
    const next = new Set(sel);
    pageRows.forEach((r) => (pageAllSelected ? next.delete(r.index) : next.add(r.index)));
    return next;
  });
  const addToCoupon = () => {
    // Kupona yalnızca kolonun sayıları gider, havuz ID'si gitmez.
    const cols = rows.filter((r) => selected.has(r.index)).map((r) => toColumn(r.main_numbers, r.bonus_number));
    if (addColumns(cols, game.id)) setSelected(new Set());
  };

  const copy = async () => {
    await navigator.clipboard.writeText(rows.map((r) => `${r.index}\t${r.formatted}`).join("\n"));
    toast.success(`${fmt(rows.length)} satır kopyalandı`);
  };
  const exportExcel = async () => {
    setExporting(true);
    try {
      const { data } = await game.poolApi.post("/bulk-lookup/export-excel", { ids }, { responseType: "blob" });
      downloadBlob(data, game.bulkExportFile(rows.length));
      toast.success("Excel dosyası indirildi");
    } catch {
      toast.error("Excel indirme hatası");
    } finally {
      setExporting(false);
    }
  };
  const clear = async () => {
    const ok = await confirmAction({ title: "Sorgu listesi temizlensin mi?", message: `Listedeki ${fmt(ids.length)} ID çıkarılır.`, confirmText: "Temizle" });
    if (ok) onClear();
  };

  const action = (
    <div className="flex flex-wrap gap-2">
      <button data-testid="bulk-add-coupon-button" onClick={addToCoupon} disabled={!selected.size} className="btn btn-primary">
        <Ticket className="h-4 w-4" /> Kupona Ekle{selected.size ? ` (${selected.size})` : ""}
      </button>
      <button data-testid="bulk-copy-button" onClick={copy} disabled={!rows.length} className="btn btn-ghost"><Copy className="h-4 w-4" /> Kopyala</button>
      <button data-testid="bulk-excel-button" onClick={exportExcel} disabled={!rows.length || exporting} className="btn btn-ghost">
        {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />} Excel'e Aktar
      </button>
      <button data-testid="bulk-clear-button" onClick={clear} disabled={!ids.length} className="btn btn-danger"><Trash2 className="h-4 w-4" /></button>
    </div>
  );

  return (
    <Panel testId="bulk-results-section" title={`Eşleşen ${game.label} Kolonları`} icon={ListChecks} action={action} delay={160}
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
          {!!rows.length && (
            <p data-testid="bulk-select-hint" className="text-xs text-slate-500">
              Kupona eklemek istediğiniz kolonları seçin{selected.size ? <> · <span className="text-amber-300">{selected.size} seçili</span> · <button onClick={() => setSelected(new Set())} className="underline hover:text-slate-300">seçimi kaldır</button></> : ""}. Kupona yalnızca sayılar eklenir, ID eklenmez.
            </p>
          )}
          <div className="overflow-x-auto">
            <table data-testid="bulk-results-table" className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-[0.15em] text-slate-500 border-b border-slate-800">
                  <th className="py-3 pr-3 w-8">
                    <input type="checkbox" data-testid="bulk-select-page" checked={pageAllSelected} onChange={togglePage} disabled={!pageRows.length}
                      className="h-4 w-4 accent-amber-500 cursor-pointer align-middle" aria-label="Bu sayfadakilerin tümünü seç" />
                  </th>
                  <th className="py-3 pr-4 font-semibold hidden sm:table-cell">#</th>
                  <th className="py-3 pr-4 font-semibold hidden sm:table-cell">ID</th>
                  <th className="py-3 pr-4 font-semibold">Kolon</th>
                  <th className="py-3 pr-4 font-semibold hidden md:table-cell">Format</th>
                  <th className="py-3" />
                </tr>
              </thead>
              <tbody>
                {pageRows.map((r, k) => (
                  <tr key={r.index} data-testid={`bulk-row-${r.index}`} onClick={() => toggle(r.index)}
                    className={`border-b border-slate-800/60 cursor-pointer transition-colors ${selected.has(r.index) ? "bg-amber-500/[0.07]" : "hover:bg-slate-800/30"}`}>
                    <td className="py-3 pr-3">
                      <input type="checkbox" data-testid={`bulk-select-${r.index}`} checked={selected.has(r.index)} onChange={() => toggle(r.index)} onClick={(e) => e.stopPropagation()}
                        className="h-4 w-4 accent-amber-500 cursor-pointer align-middle" aria-label={`${r.formatted} kolonunu seç`} />
                    </td>
                    <td className="py-3 pr-4 font-mono text-slate-500 hidden sm:table-cell">{p * PAGE + k + 1}</td>
                    <td className="py-3 pr-4 font-mono text-amber-300 hidden sm:table-cell">#{fmt(r.index)}</td>
                    <td className="py-3 pr-4">
                      {/* Dar ekranda sıra ve ID topların üstünde, toplar küçük */}
                      <div className="sm:hidden mb-1.5 font-mono text-xs"><span className="text-slate-500">{p * PAGE + k + 1}.</span> <span className="text-amber-300">#{fmt(r.index)}</span></div>
                      <div className="sm:hidden min-w-max"><ComboBalls main={r.main_numbers} bonus={r.bonus_number} size="xs" /></div>
                      <div className="hidden sm:block min-w-max"><ComboBalls main={r.main_numbers} bonus={r.bonus_number} size="sm" /></div>
                    </td>
                    <td className="py-3 pr-4 font-mono text-slate-300 whitespace-nowrap hidden md:table-cell">{r.formatted}</td>
                    <td className="py-3 text-right">
                      <button data-testid={`bulk-remove-${r.index}`} onClick={(e) => { e.stopPropagation(); onRemove(r.index); }} className="p-2 rounded-md text-slate-500 hover:text-rose-400" aria-label="Listeden çıkar"><X className="h-4 w-4" /></button>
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
