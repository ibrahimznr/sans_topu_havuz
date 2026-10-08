import { useState } from "react";
import { PlusCircle, Loader2, ClipboardList } from "lucide-react";
import { toast } from "sonner";
import { drawApi } from "@/lib/api";
import { Panel, Label } from "@/components/Panel";
import BulkEntry from "@/components/draws/BulkEntry";

const today = () => new Date().toISOString().slice(0, 10);

const validate = (main, bonus) => {
  const nums = main.map(Number);
  if (main.some((v) => v === "") || bonus === "") return "5 ana sayı ve artı top girilmelidir.";
  if (nums.some((n) => !Number.isInteger(n) || n < 1 || n > 34)) return "Ana sayılar 1-34 arasında olmalıdır.";
  if (new Set(nums).size !== 5) return "Ana sayılar birbirinden farklı olmalıdır.";
  const b = Number(bonus);
  if (!Number.isInteger(b) || b < 1 || b > 14) return "Artı top 1-14 arasında olmalıdır.";
  return null;
};

const DrawEntry = ({ onAdded }) => {
  const [date, setDate] = useState(today());
  const [main, setMain] = useState(["", "", "", "", ""]);
  const [bonus, setBonus] = useState("");
  const [loading, setLoading] = useState(false);
  const [bulk, setBulk] = useState(false);
  const error = validate(main, bonus);

  const submit = async (e) => {
    e.preventDefault();
    if (error) return toast.error(error);
    setLoading(true);
    try {
      await drawApi.post("", { draw_date: date || null, main_numbers: main.map(Number), bonus_number: Number(bonus) });
      toast.success("Çekiliş kaydedildi");
      setMain(["", "", "", "", ""]);
      setBonus("");
      onAdded();
    } catch (err) {
      const d = err.response?.data?.detail;
      toast.error(Array.isArray(d) ? d[0]?.msg?.replace("Value error, ", "") : d || "Kaydedilemedi");
    } finally {
      setLoading(false);
    }
  };

  const toggle = <button data-testid="draw-bulk-toggle" type="button" onClick={() => setBulk((b) => !b)} className="btn btn-ghost"><ClipboardList className="h-4 w-4" /> {bulk ? "Tekli Giriş" : "Toplu Ekle"}</button>;

  return (
    <Panel testId="draw-entry-section" title="Çekiliş Sonucu Gir" desc="Tarih, 5 ana sayı (1–34) ve artı top (1–14)" icon={PlusCircle} action={toggle} delay={60}>
      {bulk ? <BulkEntry onAdded={onAdded} /> : (
        <form onSubmit={submit} className="flex flex-col lg:flex-row lg:items-end gap-4">
          <label className="flex flex-col gap-2"><Label>Tarih</Label>
            <input data-testid="draw-date-input" type="date" value={date} onChange={(e) => setDate(e.target.value)} className="field" />
          </label>
          <div className="flex flex-col gap-2"><Label>Ana Sayılar</Label>
            <div className="flex gap-2">
              {main.map((v, i) => (
                <input key={i} data-testid={`draw-main-input-${i}`} type="number" min={1} max={34} value={v} placeholder="–"
                  onChange={(e) => setMain((m) => m.map((x, j) => (j === i ? e.target.value : x)))}
                  className="field ball-input ball-input-main" />
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-2"><Label>Artı</Label>
            <input data-testid="draw-bonus-input" type="number" min={1} max={14} value={bonus} placeholder="+" onChange={(e) => setBonus(e.target.value)} className="field ball-input ball-input-bonus" />
          </div>
          <button data-testid="draw-submit-button" type="submit" disabled={loading || !!error} className="btn btn-primary btn-lg lg:ml-auto justify-center">
            {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : <PlusCircle className="h-5 w-5" />} Kaydet & Eşleştir
          </button>
        </form>
      )}
    </Panel>
  );
};

export default DrawEntry;
