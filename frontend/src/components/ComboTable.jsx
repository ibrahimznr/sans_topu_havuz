import { Copy } from "lucide-react";
import { toast } from "sonner";
import { fmt } from "@/lib/api";
import { ComboBalls } from "@/components/Ball";

const copy = async (text) => {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(`Kopyalandı: ${text}`);
  } catch {
    toast.error("Kopyalanamadı");
  }
};

// selected + onToggle verilirse satırlar seçilebilir olur (kupona eklemek için).
const ComboTable = ({ rows, testId, rowPrefix, selected, onToggle, onToggleAll }) => {
  const selectable = !!(selected && onToggle);
  const allSelected = selectable && rows.length > 0 && rows.every((r) => selected.has(r.index));
  return (
  <div className="overflow-x-auto -mx-1" data-testid={testId}>
    <table className="w-full min-w-[560px] text-sm">
      <thead>
        <tr className="text-left text-[11px] uppercase tracking-[0.16em] text-slate-500 border-b border-slate-800">
          {selectable && (
            <th className="py-3 pl-2 pr-1 w-8">
              <input type="checkbox" data-testid={`${rowPrefix}-select-all`} checked={allSelected} onChange={onToggleAll} disabled={!rows.length || !onToggleAll}
                className="h-4 w-4 accent-amber-500 cursor-pointer align-middle" aria-label="Tümünü seç" />
            </th>
          )}
          <th className="py-3 px-2 font-semibold w-28">Sıra</th>
          <th className="py-3 px-2 font-semibold">Kombinasyon</th>
          <th className="py-3 px-2 font-semibold">Format</th>
          <th className="py-3 px-2 w-12" />
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.index} data-testid={`${rowPrefix}-row-${r.index}`} onClick={selectable ? () => onToggle(r.index) : undefined}
            className={`border-b border-slate-800/60 transition-colors ${selectable ? "cursor-pointer" : ""} ${selectable && selected.has(r.index) ? "bg-amber-500/[0.07]" : "hover:bg-slate-800/30"}`}>
            {selectable && (
              <td className="py-3 pl-2 pr-1">
                <input type="checkbox" data-testid={`${rowPrefix}-select-${r.index}`} checked={selected.has(r.index)} onChange={() => onToggle(r.index)} onClick={(e) => e.stopPropagation()}
                  className="h-4 w-4 accent-amber-500 cursor-pointer align-middle" aria-label={`${r.formatted} kolonunu seç`} />
              </td>
            )}
            <td className="py-3 px-2 font-mono text-slate-400 tabular-nums">#{fmt(r.index)}</td>
            <td className="py-3 px-2"><div className="min-w-max"><ComboBalls main={r.main_numbers ?? r.numbers} bonus={r.bonus_number} /></div></td>
            <td className="py-3 px-2 font-mono text-amber-300/90">{r.formatted}</td>
            <td className="py-3 px-2">
              <button data-testid={`${rowPrefix}-copy-${r.index}`} onClick={(e) => { e.stopPropagation(); copy(r.formatted); }} className="p-2 rounded-md text-slate-400 hover:text-amber-300 hover:bg-slate-800 transition-colors" aria-label="Kopyala">
                <Copy className="h-4 w-4" />
              </button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
  );
};

export default ComboTable;
