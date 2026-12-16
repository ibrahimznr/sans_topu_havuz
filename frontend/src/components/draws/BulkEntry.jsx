import { useRef, useState } from "react";
import { Upload, Loader2, FileSpreadsheet, Download } from "lucide-react";
import { toast } from "sonner";
import { drawApi, downloadBlob } from "@/lib/api";
import { Label } from "@/components/Panel";

const apiError = async (err, fallback) => {
  let d = err.response?.data;
  if (d instanceof Blob) {
    try { d = JSON.parse(await d.text()); } catch { d = null; }
  }
  const detail = d?.detail;
  return Array.isArray(detail) ? detail[0]?.msg : detail || fallback;
};

const BulkEntry = ({ onAdded }) => {
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [templateLoading, setTemplateLoading] = useState(false);
  const [errors, setErrors] = useState([]);
  const [errorSource, setErrorSource] = useState("Satır");
  const fileRef = useRef(null);

  const report = (data, source) => {
    setErrors(data.errors);
    setErrorSource(source);
    if (data.added) {
      toast.success(`${data.added} çekiliş eklendi`);
      onAdded();
    }
    if (data.errors.length) toast.warning(`${data.errors.length} satır eklenemedi`);
  };

  const submit = async () => {
    setLoading(true);
    try {
      const { data } = await drawApi.post("/bulk", { text });
      report(data, "Satır");
      if (!data.errors.length) setText("");
    } catch {
      toast.error("Toplu ekleme başarısız");
    } finally {
      setLoading(false);
    }
  };

  const downloadTemplate = async () => {
    setTemplateLoading(true);
    try {
      const { data } = await drawApi.get("/import-template", { responseType: "blob" });
      downloadBlob(data, "cekilis_sablonu.xlsx");
    } catch (err) {
      toast.error(await apiError(err, "Şablon indirilemedi"));
    } finally {
      setTemplateLoading(false);
    }
  };

  const importExcel = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!/\.xlsx$/i.test(file.name)) return toast.error("Lütfen .xlsx uzantılı bir Excel dosyası seçin");
    const form = new FormData();
    form.append("file", file);
    setImporting(true);
    try {
      const { data } = await drawApi.post("/import-excel", form);
      report(data, "Excel satırı");
    } catch (err) {
      toast.error(await apiError(err, "Excel yüklenemedi"));
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div data-testid="draw-excel-import" className="rounded-xl border border-dashed border-slate-700 bg-slate-900/40 p-4 flex flex-col md:flex-row md:items-center gap-4">
        <div className="flex items-start gap-3 flex-1 min-w-0">
          <FileSpreadsheet className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-100">Excel ile toplu yükle</p>
            <p className="text-xs text-slate-400 mt-1 leading-relaxed">
              Şablonu indirin, her satıra bir çekiliş yazın (Tarih, Sayı 1–5, Artı Top) ve dosyayı yükleyin.
              Uygulamanın dışa aktardığı Excel de yüklenebilir.
            </p>
          </div>
        </div>
        <div className="flex flex-col sm:flex-row gap-2 shrink-0">
          <button data-testid="draw-excel-template-button" type="button" onClick={downloadTemplate} disabled={templateLoading} className="btn btn-ghost justify-center">
            {templateLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Şablonu İndir
          </button>
          <button data-testid="draw-excel-import-button" type="button" onClick={() => fileRef.current?.click()} disabled={importing} className="btn btn-primary justify-center">
            {importing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} Excel Yükle
          </button>
          <input ref={fileRef} data-testid="draw-excel-file-input" type="file" className="hidden"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={importExcel} />
        </div>
      </div>

      <div className="space-y-3">
        <Label>Ya da metin olarak yapıştırın</Label>
        <textarea data-testid="draw-bulk-textarea" value={text} onChange={(e) => setText(e.target.value)} rows={6}
          placeholder={"Her satıra bir çekiliş:\n01.06.2026 5,12,23,27,34+8\n2026-05-28 3 9 14 22 31 2"}
          style={{ height: "auto", minHeight: "9rem" }}
          className="field w-full py-3 leading-relaxed" />
        <button data-testid="draw-bulk-submit-button" onClick={submit} disabled={loading || !text.trim()} className="btn btn-primary">
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} Satırları Ekle
        </button>
      </div>

      {errors.length > 0 && (
        <ul data-testid="draw-bulk-errors" className="text-xs text-rose-300 space-y-1 font-mono break-words">
          {errors.map((e) => <li key={e.line}>{errorSource} {e.line}: {e.text} → {e.error}</li>)}
        </ul>
      )}
    </div>
  );
};

export default BulkEntry;
