import { useEffect, useState, useCallback } from "react";
import { Target, RefreshCw, Loader2, AlertCircle } from "lucide-react";
import api from "@/lib/api";
import { Panel } from "@/components/Panel";
import ComboTable from "@/components/ComboTable";

const Samples = ({ total, resetKey }) => {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/sample?count=5");
      setRows(data);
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

  return (
    <Panel testId="random-samples-container" title="Örnek Tahminler" desc="Üretilen havuzdan rastgele seçilmiş 5 kolon" icon={Target} delay={200}
      action={<button data-testid="refresh-random-samples-button" onClick={load} disabled={loading || !total} className="btn btn-ghost"><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Yeni 5 Kolon</button>}>
      {!total ? (
        <div data-testid="samples-empty-state" className="text-center py-12 text-slate-500">
          <AlertCircle className="h-10 w-10 mx-auto mb-3 text-slate-700" />
          <p>Henüz kombinasyon oluşturulmadı</p>
          <p className="text-sm mt-1">"1.030.144 Benzersiz Üret" butonuna tıklayın</p>
        </div>
      ) : loading && !rows.length ? (
        <div className="flex justify-center py-12"><Loader2 className="h-7 w-7 animate-spin text-amber-400" /></div>
      ) : (
        <ComboTable rows={rows} testId="random-samples-table" rowPrefix="sample" />
      )}
    </Panel>
  );
};

export default Samples;
