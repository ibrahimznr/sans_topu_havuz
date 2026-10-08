import { History, Trash2 } from "lucide-react";
import { fmt } from "@/lib/api";
import { Panel } from "@/components/Panel";

const MEAN_LABEL = { none: "Serbest", arithmetic: "Aritmetik", geometric: "Geometrik", harmonic: "Harmonik" };

const BatchHistory = ({ items, activeId, onOpen, onDelete }) => (
  <Panel testId="id-history-section" title="Kayıtlı Listeler" desc="Son 10 üretim (MongoDB)" icon={History} delay={120}>
    {!items.length ? (
      <p data-testid="id-history-empty" className="text-sm text-slate-500 py-6 text-center">Henüz kayıt yok</p>
    ) : (
      <ul className="space-y-2">
        {items.map((b) => (
          <li key={b.id} className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 transition-colors ${b.id === activeId ? "border-amber-500/50 bg-amber-500/5" : "border-slate-800 hover:border-slate-700"}`}>
            <button data-testid={`id-history-open-${b.id}`} onClick={() => onOpen(b.id)} className="flex-1 text-left min-w-0">
              <p className="text-sm text-slate-100 font-mono truncate">{fmt(b.params.count)} ID · {fmt(b.params.min_value)}–{fmt(b.params.max_value)}</p>
              <p className="text-xs text-slate-400 truncate">
                {MEAN_LABEL[b.params.mean_type]}{b.params.mean_type !== "none" ? ` = ${fmt(b.params.target_mean)}` : ""} · {b.params.distribution === "homogeneous" ? "Homojen" : "Stokastik"} · {new Date(b.created_at).toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short" })}
              </p>
            </button>
            <button data-testid={`id-history-delete-${b.id}`} onClick={() => onDelete(b.id)} className="p-2 rounded-md text-slate-500 hover:text-rose-300 hover:bg-slate-800 transition-colors" aria-label="Sil">
              <Trash2 className="h-4 w-4" />
            </button>
          </li>
        ))}
      </ul>
    )}
  </Panel>
);

export default BatchHistory;
