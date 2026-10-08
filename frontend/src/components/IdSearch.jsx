import { useState } from "react";
import { Search, Loader2, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import api, { fmt } from "@/lib/api";
import { Panel, Label } from "@/components/Panel";
import { ComboBalls } from "@/components/Ball";

const IdSearch = ({ total, resetKey }) => {
  const [id, setId] = useState("");
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [lastReset, setLastReset] = useState(resetKey);
  if (lastReset !== resetKey) { setLastReset(resetKey); setResult(null); setId(""); }

  const search = async () => {
    const n = parseInt(id, 10);
    if (isNaN(n) || n <= 0) return toast.error("Lütfen geçerli bir sıra numarası girin");
    if (n > total) return toast.error(`Sıra no ${fmt(total)} veya daha küçük olmalıdır`);
    setLoading(true);
    try {
      const { data } = await api.get(`/combination/${n}`);
      setResult(data);
      toast.success(`#${fmt(n)} numaralı kombinasyon bulundu`);
    } catch (e) {
      toast.error(e.response?.data?.detail || "Kombinasyon bulunamadı");
      setResult(null);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Panel testId="id-search-section" title="Sıra No ile Ara" desc="Kombinasyon sıra numarasını girerek doğrudan getirin" icon={Search} delay={80}>
      <div className="flex flex-col sm:flex-row gap-3">
        <input
          data-testid="id-search-input"
          type="number"
          min={1}
          value={id}
          onChange={(e) => setId(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && search()}
          placeholder={total ? `1 – ${fmt(total)}` : "Önce kombinasyon üretin"}
          className="field flex-1"
        />
        <button data-testid="id-search-submit-button" onClick={search} disabled={loading || !total || !id} className="btn btn-primary">
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />} Ara
        </button>
        {result && (
          <button data-testid="id-search-clear-button" onClick={() => { setId(""); setResult(null); }} className="btn btn-ghost">
            <RotateCcw className="h-4 w-4" /> Temizle
          </button>
        )}
      </div>
      {result && (
        <div data-testid="id-search-result-container" className="mt-6 rounded-xl border border-slate-800 bg-slate-950/50 p-5 pop">
          <Label>#{fmt(result.index)} numaralı kombinasyon</Label>
          <div className="mt-4"><ComboBalls main={result.main_numbers} bonus={result.bonus_number} size="lg" testIdPrefix="id-result" /></div>
          <code data-testid="id-search-formatted-string" className="inline-block mt-5 font-mono text-sm text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-md px-3 py-1.5">
            {result.formatted}
          </code>
        </div>
      )}
    </Panel>
  );
};

export default IdSearch;
