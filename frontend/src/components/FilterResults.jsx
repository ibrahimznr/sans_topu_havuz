import { useEffect, useState } from "react";
import { CheckCircle2, XCircle, Ticket } from "lucide-react";
import { fmt } from "@/lib/api";
import { Panel } from "@/components/Panel";
import ComboTable from "@/components/ComboTable";
import { useCoupon, toColumn } from "@/context/CouponContext";

const FilterResults = ({ result }) => {
  const [selected, setSelected] = useState(() => new Set());
  const { addColumns } = useCoupon();
  const rows = result.found ? result.results : [];

  // Yeni filtre sonucu gelince seçim sıfırlanır
  useEffect(() => { setSelected(new Set()); }, [result]);

  const toggle = (idx) => setSelected((sel) => {
    const next = new Set(sel);
    next.has(idx) ? next.delete(idx) : next.add(idx);
    return next;
  });
  const toggleAll = () => setSelected((sel) => (rows.every((r) => sel.has(r.index)) ? new Set() : new Set(rows.map((r) => r.index))));
  const addToCoupon = () => {
    // Kupona yalnızca sayılar gider, havuz ID'si gitmez.
    const cols = rows.filter((r) => selected.has(r.index)).map((r) => toColumn(r.main_numbers, r.bonus_number));
    if (addColumns(cols)) setSelected(new Set());
  };

  const action = (
    <div className="flex flex-wrap items-center gap-2">
      {result.found && (
        <button data-testid="filter-add-coupon-button" onClick={addToCoupon} disabled={!selected.size} className="btn btn-primary">
          <Ticket className="h-4 w-4" /> Kupona Ekle{selected.size ? ` (${selected.size})` : ""}
        </button>
      )}
      <span data-testid="filter-results-count" className="font-mono text-sm text-slate-300 bg-slate-800/70 border border-slate-700 rounded-full px-3 py-1">{fmt(result.total_found)} sonuç</span>
    </div>
  );

  return (
    <Panel testId="filter-results-section" title="Filtrelenen Kombinasyonlar" icon={result.found ? CheckCircle2 : XCircle} action={action}>
      <p data-testid="filter-results-message" className={`text-sm mb-4 ${result.found ? "text-emerald-300" : "text-rose-300"}`}>{result.message}</p>
      {result.found && (
        <ComboTable rows={rows} testId="filter-results-table" rowPrefix="filter" selected={selected} onToggle={toggle} onToggleAll={toggleAll} />
      )}
      {result.total_found > 100 && (
        <p className="text-xs text-slate-500 mt-3">Toplam {fmt(result.total_found)} sonuçtan ilk 100 tanesi gösteriliyor.</p>
      )}
    </Panel>
  );
};

export default FilterResults;
