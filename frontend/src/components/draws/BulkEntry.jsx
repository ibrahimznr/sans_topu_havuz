import { useState } from "react";
import { Upload, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { drawApi } from "@/lib/api";

const BulkEntry = ({ onAdded }) => {
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState([]);

  const submit = async () => {
    setLoading(true);
    try {
      const { data } = await drawApi.post("/bulk", { text });
      setErrors(data.errors);
      if (data.added) {
        toast.success(`${data.added} çekiliş eklendi`);
        onAdded();
      }
      if (data.errors.length) toast.warning(`${data.errors.length} satır eklenemedi`);
      else setText("");
    } catch {
      toast.error("Toplu ekleme başarısız");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <textarea data-testid="draw-bulk-textarea" value={text} onChange={(e) => setText(e.target.value)} rows={6}
        placeholder={"Her satıra bir çekiliş:\n01.06.2026 5,12,23,27,34+8\n2026-05-28 3 9 14 22 31 2"}
        className="field w-full h-auto py-3 leading-relaxed" />
      <button data-testid="draw-bulk-submit-button" onClick={submit} disabled={loading || !text.trim()} className="btn btn-primary">
        {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} Satırları Ekle
      </button>
      {errors.length > 0 && (
        <ul data-testid="draw-bulk-errors" className="text-xs text-rose-300 space-y-1 font-mono">
          {errors.map((e) => <li key={e.line}>Satır {e.line}: {e.text} → {e.error}</li>)}
        </ul>
      )}
    </div>
  );
};

export default BulkEntry;
