import { useState } from "react";
import { ListChecks, FileSpreadsheet, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { drawApi, downloadBlob } from "@/lib/api";
import { Panel } from "@/components/Panel";
import DrawRow from "@/components/draws/DrawRow";

const DrawList = ({ draws, onDelete }) => {
  const [exporting, setExporting] = useState(false);

  const exportExcel = async () => {
    setExporting(true);
    try {
      const { data } = await drawApi.get("/export-excel", { responseType: "blob" });
      downloadBlob(data, `cekilisler_${draws.length}.xlsx`);
      toast.success("Excel dosyası indirildi");
    } catch {
      toast.error("Excel indirme hatası");
    } finally {
      setExporting(false);
    }
  };

  const action = (
    <button data-testid="draws-excel-export-button" onClick={exportExcel} disabled={exporting || !draws.length} className="btn btn-primary">
      {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />} Excel'e Aktar
    </button>
  );

  return (
    <Panel testId="draw-list-section" title="Girilen Çekilişler & Havuz Eşleşmeleri" desc="Her çekilişin üretilen havuzdaki ID'si ve kısmi eşleşme sayıları" icon={ListChecks} action={action} delay={200}>
      {!draws.length ? (
        <p data-testid="draw-list-empty" className="text-sm text-slate-500 text-center py-8">Henüz çekiliş girilmedi</p>
      ) : (
        <ul className="space-y-3">{draws.map((d) => <DrawRow key={d.id} draw={d} onDelete={onDelete} />)}</ul>
      )}
    </Panel>
  );
};

export default DrawList;
