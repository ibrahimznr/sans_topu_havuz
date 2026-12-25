import { useRef, useState } from "react";
import { Download, FileSpreadsheet, Loader2, Upload } from "lucide-react";
import { toast } from "sonner";
import { downloadBlob, iddaaApi } from "@/lib/api";
import { apiError } from "@/components/draws/BulkEntry";

// Şablon indirme herkese açık; yükleme giriş ister. Geçerli satırlar eklenir, sorunlular nedenleriyle listelenir.
const ExcelImport = ({ user, send, onNeedAuth }) => {
  const [busy, setBusy] = useState(null); // "template" | "import"
  const [report, setReport] = useState(null);
  const fileRef = useRef(null);

  const downloadTemplate = async () => {
    setBusy("template");
    try {
      const { data } = await iddaaApi.get("/matches/import-template", { responseType: "blob" });
      downloadBlob(data, "iddaa_mac_sablonu.xlsx");
    } catch (err) {
      toast.error(await apiError(err, "Şablon indirilemedi"));
    } finally {
      setBusy(null);
    }
  };

  const importFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // aynı dosya düzeltilip yeniden seçilebilsin
    if (!file) return;
    if (!/\.xlsx$/i.test(file.name)) { toast.error("Lütfen .xlsx uzantılı bir Excel dosyası seçin"); return; }
    const form = new FormData();
    form.append("file", file);
    setBusy("import");
    setReport(null);
    const data = await send("post", "/matches/import-excel", form, { error: "Excel yüklenemedi" });
    setBusy(null);
    if (!data) return;
    setReport(data);
    if (data.added) toast.success(`${data.added} maç eklendi`);
    if (data.errors.length) toast.warning(`${data.errors.length} satır eklenemedi`);
  };

  return (
    <div className="mb-6">
      <div data-testid="iddaa-excel-import" className="rounded-xl border border-dashed border-slate-700 bg-slate-900/40 p-4 flex flex-col md:flex-row md:items-center gap-4">
        <div className="flex items-start gap-3 flex-1 min-w-0">
          <FileSpreadsheet className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-100">Excel ile toplu yükle</p>
            <p className="text-xs text-slate-400 mt-1 leading-relaxed">Şablonu indirin, her satıra bir maç yazın (kod, takımlar, tarih ve kullanacağınız oranlar) ve dosyayı yükleyin.</p>
          </div>
        </div>
        <div className="flex flex-col sm:flex-row gap-2 shrink-0">
          <button type="button" data-testid="iddaa-excel-template" onClick={downloadTemplate} disabled={!!busy} className="btn btn-ghost justify-center">
            {busy === "template" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Şablonu İndir
          </button>
          <button type="button" data-testid="iddaa-excel-upload" onClick={() => (user ? fileRef.current?.click() : onNeedAuth())} disabled={!!busy} className="btn btn-primary justify-center">
            {busy === "import" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} Excel Yükle
          </button>
          <input ref={fileRef} data-testid="iddaa-excel-file" type="file" className="hidden" aria-label="Excel dosyası"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={importFile} />
        </div>
      </div>
      {report && (report.errors.length > 0 || report.unknown_columns.length > 0) && (
        <div data-testid="iddaa-excel-report" className="mt-3 text-xs space-y-2">
          <p className="text-slate-300">{report.total} satırdan {report.added} maç eklendi.</p>
          {report.unknown_columns.length > 0 && <p className="text-amber-300 break-words">Tanınmayan sütunlar atlandı: {report.unknown_columns.join(", ")}</p>}
          {report.errors.length > 0 && (
            <ul className="text-rose-300 space-y-1 font-mono break-words max-h-60 overflow-y-auto">
              {report.errors.map((x) => <li key={x.line}>Excel satırı {x.line}{x.text ? ` (${x.text})` : ""}: {x.error}</li>)}
            </ul>
          )}
        </div>
      )}
    </div>
  );
};

export default ExcelImport;
