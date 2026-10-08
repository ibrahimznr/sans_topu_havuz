import { useState } from "react";
import { FileSpreadsheet, Loader2, Info } from "lucide-react";
import { toast } from "sonner";
import api from "@/lib/api";
import { Panel, Label } from "@/components/Panel";

const rules = [
  "5 ana sayı: 1–34 arasından, birbirinden farklı",
  "1 artı top (Şans Topu): 1–14 arasından",
  "Farklı beşli sayısı: C(34,5) = 278.256",
  "Beşli × artı top olasılığı: 278.256 × 14 = 3.895.584",
  "Üretilen her kolon (5 + 1) benzersizdir, tekrar etmez",
  "Hedef havuz: 1.030.144 benzersiz kolon",
];

const ExportRules = ({ total }) => {
  const [loading, setLoading] = useState(false);

  const exportExcel = async () => {
    if (!total) return toast.error("Önce kombinasyon oluşturmanız gerekiyor!");
    setLoading(true);
    try {
      const { data } = await api.get("/export-excel", { responseType: "blob" });
      const url = URL.createObjectURL(data);
      const a = document.createElement("a");
      a.href = url;
      a.download = `sans_topu_kombinasyonlari_${total}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success("Excel dosyası indirildi");
    } catch {
      toast.error("Excel indirme hatası");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="grid lg:grid-cols-[1fr_1.2fr] gap-6">
      <Panel testId="excel-export-section" title="Excel'e Aktar" desc="İlk 100.000 kombinasyon .xlsx olarak indirilir" icon={FileSpreadsheet} delay={260}>
        <button data-testid="excel-export-button" onClick={exportExcel} disabled={loading || !total} className="btn btn-primary w-full justify-center">
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />}
          {loading ? "Hazırlanıyor..." : "Excel Olarak Kaydet"}
        </button>
      </Panel>
      <Panel testId="rules-info-box" title="Şans Topu Kuralları" icon={Info} delay={320}>
        <ul className="grid sm:grid-cols-2 gap-x-6 gap-y-3">
          {rules.map((r, i) => (
            <li key={i} className="flex gap-3 text-sm text-slate-300">
              <span className="font-mono text-amber-400/80 text-xs mt-0.5">0{i + 1}</span>{r}
            </li>
          ))}
        </ul>
        <div className="mt-5"><Label>Kombinasyonlar MongoDB'de kalıcı olarak saklanır</Label></div>
      </Panel>
    </div>
  );
};

export default ExportRules;
