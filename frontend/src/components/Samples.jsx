import { useEffect, useState, useCallback } from "react";
import { Target, RefreshCw, Loader2, AlertCircle, Ticket } from "lucide-react";
import api from "@/lib/api";
import { Panel } from "@/components/Panel";
import ComboTable from "@/components/ComboTable";
import { useCoupon, toColumn } from "@/context/CouponContext";

const Samples = ({ total, resetKey }) => {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState(() => new Set());
  const { addColumns } = useCoupon();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/sample?count=5");
      setRows(data);
      setSelected(new Set());
    } catch {
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (total > 0) load();
    else setRows([]);
  }, [total, resetKey, load]);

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
    <div className="flex flex-wrap gap-2">
      <button data-testid="samples-add-coupon-button" onClick={addToCoupon} disabled={!selected.size} className="btn btn-primary">
        <Ticket className="h-4 w-4" /> Kupona Ekle{selected.size ? ` (${selected.size})` : ""}
      </button>
      <button data-testid="refresh-random-samples-button" onClick={load} disabled={loading || !total} className="btn btn-ghost"><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Yeni 5 Kolon</button>
    </div>
  );

  return (
    <Panel testId="random-samples-container" title="Örnek Tahminler" desc="Üretilen havuzdan rastgele seçilmiş 5 kolon" icon={Target} delay={200}
      action={action}>
      {!total ? (
        <div data-testid="samples-empty-state" className="text-center py-12 text-slate-500">
          <AlertCircle className="h-10 w-10 mx-auto mb-3 text-slate-700" />
          <p>Henüz kombinasyon oluşturulmadı</p>
          <p className="text-sm mt-1">"278.256 Benzersiz Üret" butonuna tıklayın</p>
        </div>
      ) : loading && !rows.length ? (
        <div className="flex justify-center py-12"><Loader2 className="h-7 w-7 animate-spin text-amber-400" /></div>
      ) : (
        <ComboTable rows={rows} testId="random-samples-table" rowPrefix="sample" selected={selected} onToggle={toggle} onToggleAll={toggleAll} />
      )}
    </Panel>
  );
};

export default Samples;
