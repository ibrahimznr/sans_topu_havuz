import { CheckCircle2, XCircle } from "lucide-react";
import { fmt } from "@/lib/api";
import { Panel } from "@/components/Panel";
import ComboTable from "@/components/ComboTable";

const FilterResults = ({ result }) => (
  <Panel
    testId="filter-results-section"
    title="Filtrelenen Kombinasyonlar"
    icon={result.found ? CheckCircle2 : XCircle}
    action={<span data-testid="filter-results-count" className="font-mono text-sm text-slate-300 bg-slate-800/70 border border-slate-700 rounded-full px-3 py-1">{fmt(result.total_found)} sonuç</span>}
  >
    <p data-testid="filter-results-message" className={`text-sm mb-4 ${result.found ? "text-emerald-300" : "text-rose-300"}`}>{result.message}</p>
    {result.found && <ComboTable rows={result.results} testId="filter-results-table" rowPrefix="filter" />}
    {result.total_found > 100 && (
      <p className="text-xs text-slate-500 mt-3">Toplam {fmt(result.total_found)} sonuçtan ilk 100 tanesi gösteriliyor.</p>
    )}
  </Panel>
);

export default FilterResults;
