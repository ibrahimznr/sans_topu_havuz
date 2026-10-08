import { useState } from "react";
import { ListFilter, Filter, RotateCcw, Shuffle, Loader2 } from "lucide-react";
import { toast } from "sonner";
import api from "@/lib/api";
import { Panel, Label } from "@/components/Panel";
import NumberGrid from "@/components/NumberGrid";
import FilterResults from "@/components/FilterResults";

const pickRandom = (max, count) => {
  const s = new Set();
  while (s.size < count) s.add(1 + Math.floor(Math.random() * max));
  return [...s].sort((a, b) => a - b);
};

const FilterPanel = ({ total, resetKey }) => {
  const [main, setMain] = useState([]);
  const [bonus, setBonus] = useState(null);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [lastReset, setLastReset] = useState(resetKey);
  if (lastReset !== resetKey) { setLastReset(resetKey); setResult(null); }

  const toggleMain = (n) => setMain((p) => (p.includes(n) ? p.filter((x) => x !== n) : p.length < 5 ? [...p, n].sort((a, b) => a - b) : p));
  const reset = () => { setMain([]); setBonus(null); setResult(null); };
  const randomize = () => { setMain(pickRandom(34, 5)); setBonus(pickRandom(14, 1)[0]); };

  const apply = async () => {
    if (main.length !== 5) return toast.error("Lütfen tam olarak 5 ana sayı seçin");
    setLoading(true);
    try {
      const { data } = await api.post("/filter", { main_numbers: main, bonus_number: bonus });
      setResult(data);
      data.found ? toast.success(data.message) : toast.info(data.message);
    } catch {
      toast.error("Filtreleme yapılırken hata oluştu");
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <Panel testId="filter-section" title="Kombinasyon Filtreleme" desc="5 ana sayı seçin (zorunlu), isterseniz 1 artı top ekleyin" icon={ListFilter} delay={140}
        action={<button data-testid="filter-random-button" onClick={randomize} className="btn btn-ghost"><Shuffle className="h-4 w-4" /> Rastgele 5+1 Seç</button>}>
        <div className="space-y-7">
          <div>
            <div className="flex items-center justify-between mb-3">
              <Label>Ana Sayılar · 1–34</Label>
              <span data-testid="main-selected-count" className={`font-mono text-xs px-2.5 py-1 rounded-full border ${main.length === 5 ? "text-blue-200 border-blue-500/50 bg-blue-500/15" : "text-slate-400 border-slate-700"}`}>{main.length} / 5</span>
            </div>
            <NumberGrid testId="filter-main-numbers-grid" max={34} isSelected={(n) => main.includes(n)} isDisabled={() => main.length >= 5} onToggle={toggleMain} />
          </div>
          <div>
            <div className="flex items-center justify-between mb-3">
              <Label>Artı Top · 1–14 (opsiyonel)</Label>
              <span data-testid="bonus-selected-value" className={`font-mono text-xs px-2.5 py-1 rounded-full border ${bonus ? "text-rose-200 border-rose-500/50 bg-rose-500/15" : "text-slate-400 border-slate-700"}`}>{bonus ? `+${bonus}` : "Seçilmedi"}</span>
            </div>
            <div className="max-w-md"><NumberGrid testId="filter-bonus-numbers-grid" max={14} bonus isSelected={(n) => bonus === n} isDisabled={() => false} onToggle={(n) => setBonus((p) => (p === n ? null : n))} /></div>
            {!bonus && <p className="text-xs text-slate-500 mt-3">Artı top seçilmezse, 5 ana sayıyla eşleşen tüm bonus değerleri listelenir.</p>}
          </div>
          <div className="flex flex-col sm:flex-row gap-3 pt-5 border-t border-slate-800">
            <button data-testid="filter-apply-button" onClick={apply} disabled={loading || main.length !== 5 || !total} className="btn btn-primary flex-1 justify-center">
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Filter className="h-4 w-4" />} Filtrele
            </button>
            <button data-testid="filter-clear-selection-button" onClick={reset} disabled={!main.length && !bonus && !result} className="btn btn-ghost justify-center">
              <RotateCcw className="h-4 w-4" /> Temizle
            </button>
          </div>
        </div>
      </Panel>
      {result && <FilterResults result={result} />}
    </>
  );
};

export default FilterPanel;
