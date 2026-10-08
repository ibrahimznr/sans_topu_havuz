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

const ComboTable = ({ rows, testId, rowPrefix }) => (
  <div className="overflow-x-auto -mx-1" data-testid={testId}>
    <table className="w-full min-w-[560px] text-sm">
      <thead>
        <tr className="text-left text-[11px] uppercase tracking-[0.16em] text-slate-500 border-b border-slate-800">
          <th className="py-3 px-2 font-semibold w-28">Sıra</th>
          <th className="py-3 px-2 font-semibold">Kombinasyon</th>
          <th className="py-3 px-2 font-semibold">Format</th>
          <th className="py-3 px-2 w-12" />
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.index} data-testid={`${rowPrefix}-row-${r.index}`} className="border-b border-slate-800/60 hover:bg-slate-800/30 transition-colors">
            <td className="py-3 px-2 font-mono text-slate-400 tabular-nums">#{fmt(r.index)}</td>
            <td className="py-3 px-2"><ComboBalls main={r.main_numbers} bonus={r.bonus_number} /></td>
            <td className="py-3 px-2 font-mono text-amber-300/90">{r.formatted}</td>
            <td className="py-3 px-2">
              <button data-testid={`${rowPrefix}-copy-${r.index}`} onClick={() => copy(r.formatted)} className="p-2 rounded-md text-slate-400 hover:text-amber-300 hover:bg-slate-800 transition-colors" aria-label="Kopyala">
                <Copy className="h-4 w-4" />
              </button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

export default ComboTable;
