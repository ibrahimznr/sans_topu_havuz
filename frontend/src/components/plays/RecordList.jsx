import { useEffect, useState } from "react";
import { FileSpreadsheet, ListChecks, Loader2, Pencil, Plus, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { downloadBlob, errorText, playApi } from "@/lib/api";
import { Panel } from "@/components/Panel";
import { confirmAction } from "@/components/ConfirmBar";
import { fmtDay } from "@/components/coupon/ResultTab";
import { money } from "@/lib/money";
import { OFFICIAL_NOTE, PLAY_GAMES, tierLabel } from "@/lib/plays";
import RecordForm from "@/components/plays/RecordForm";
import BulkImport, { LastImport } from "@/components/plays/BulkImport";

const Record = ({ r, onEdit, onDelete }) => (
  <li data-testid={`record-${r.id}`} className="py-4 flex flex-col sm:flex-row sm:items-start gap-3">
    <div className="flex-1 min-w-0">
      <p className="text-sm font-semibold text-slate-100 break-words">{r.game_label}{r.name ? ` · ${r.name}` : ""}</p>
      <p className="text-xs text-slate-500 mt-0.5">{[fmtDay(r.date), r.column_count && `${r.column_count} kolon`, r.coupon_no && `Kupon no ${r.coupon_no}`, r.group_name].filter(Boolean).join(" · ")}</p>
      {r.hits.length > 0 && <p className="text-xs text-slate-400 mt-1">{r.hits.map((h) => r.won_override ? `${h.count} × ${tierLabel(h.tier)}` : `${h.count} × ${tierLabel(h.tier)}: ${h.prize == null ? "ikramiye tutarı bekleniyor" : money(h.prize)}`).join(" · ")}</p>}
      {r.won_override && <p data-testid="record-override" className="text-xs text-slate-400 mt-1">{r.state_label}</p>}
      {r.state !== "kesin" && <p data-testid="record-state" className="text-xs text-amber-300 mt-1">{r.state_label}</p>}
    </div>
    <div className="flex items-center justify-between sm:justify-end gap-3">
      <dl className="grid grid-cols-3 gap-4 text-right text-xs tabular-nums">
        <div><dt className="text-slate-500">Harcanan</dt><dd className="text-slate-200 mt-0.5">{money(r.paid)}</dd></div>
        <div><dt className="text-slate-500">Kazanılan</dt><dd className="text-slate-200 mt-0.5">{r.won == null ? "Belli değil" : money(r.won)}</dd></div>
        <div><dt className="text-slate-500">Net</dt><dd className="font-bold text-slate-50 mt-0.5">{r.net == null ? "Belli değil" : money(r.net)}</dd></div>
      </dl>
      <div className="flex shrink-0">
        <button type="button" onClick={onEdit} data-testid={`record-edit-${r.id}`} className="p-2 rounded-md text-slate-400 hover:text-amber-300" aria-label="Kaydı düzenle" title="Düzenle"><Pencil className="h-4 w-4" /></button>
        <button type="button" onClick={onDelete} data-testid={`record-delete-${r.id}`} className="p-2 rounded-md text-slate-400 hover:text-rose-400" aria-label="Kaydı sil" title="Sil"><Trash2 className="h-4 w-4" /></button>
      </div>
    </div>
  </li>
);

const RecordList = ({ year, month, version, onChanged }) => {
  const [scope, setScope] = useState("month");
  const [game, setGame] = useState("");
  const [rows, setRows] = useState(null);
  const [editing, setEditing] = useState(null); // kayıt id'si, "new" ya da "import"
  const [exporting, setExporting] = useState(false);
  const [shown, setShown] = useState(50);
  const params = { scope, year, month, ...(game ? { game } : {}) };
  const key = JSON.stringify(params);

  useEffect(() => {
    let live = true;
    playApi.get("", { params: JSON.parse(key) }).then(({ data }) => live && setRows(data)).catch((e) => { if (live) { setRows([]); toast.error(errorText(e, "Kayıtlar yüklenemedi")); } });
    return () => { live = false; };
  }, [key, version]);
  useEffect(() => { setShown(50); }, [key]);

  const remove = async (r) => {
    const coupon = r.kind === "coupon";
    if (!(await confirmAction({ title: "Bu kayıt silinsin mi?", message: coupon ? `"${r.name}" kuponunun oynandı işareti kalkar, kupon yeniden taslak olur.` : "Harcama ve kazanç günlükten çıkarılır.", confirmText: "Sil" }))) return;
    try {
      await playApi.delete(`/${r.id}`);
      toast.success("Kayıt silindi");
      onChanged();
    } catch (e) {
      toast.error(errorText(e, "Kayıt silinemedi"));
    }
  };
  const exportExcel = async () => {
    setExporting(true);
    try {
      const { data } = await playApi.get("/export-excel", { params, responseType: "blob" });
      downloadBlob(data, "harcama_gunlugum.xlsx");
    } catch {
      toast.error("Excel oluşturulamadı");
    } finally {
      setExporting(false);
    }
  };
  const done = () => { setEditing(null); onChanged(); };

  return (
    <Panel testId="plays-records" title="Kayıtlar" icon={ListChecks} action={(
      <div className="flex flex-wrap gap-2">
        <button type="button" data-testid="record-add" onClick={() => setEditing("new")} className="btn btn-primary"><Plus className="h-4 w-4" /> Elle Ekle</button>
        <button type="button" data-testid="bulk-open" onClick={() => setEditing("import")} disabled={editing === "import"} className="btn btn-ghost"><Upload className="h-4 w-4" /> Toplu İçe Aktar</button>
        <button type="button" data-testid="plays-export" onClick={exportExcel} disabled={exporting || !rows?.length} className="btn btn-ghost">{exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />} Excel'e Aktar</button>
      </div>)}>
      {editing === "import" && <BulkImport onSaved={onChanged} onClose={() => setEditing(null)} />}
      <LastImport version={version} onChanged={onChanged} />
      <div className="grid grid-cols-2 sm:flex gap-3 mb-4">
        <select aria-label="Dönem" data-testid="plays-scope" className="field min-w-0" value={scope} onChange={(e) => setScope(e.target.value)}>
          <option value="month">Seçili ay</option><option value="year">Seçili yıl</option><option value="all">Tüm kayıtlar</option>
        </select>
        <select aria-label="Oyun" data-testid="plays-game" className="field min-w-0" value={game} onChange={(e) => setGame(e.target.value)}>
          <option value="">Bütün oyunlar</option>{PLAY_GAMES.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
        </select>
      </div>
      {editing === "new" && <RecordForm onDone={done} onCancel={() => setEditing(null)} />}
      {rows === null ? <Loader2 className="h-6 w-6 animate-spin text-amber-400" /> : !rows.length ? (
        <p data-testid="plays-empty" className="text-sm text-slate-400 py-4">Bu seçimde kayıt yok. Kupon kutusunda Taslaklarım'dan bir kuponu oynandı olarak işaretleyin ya da elle kayıt ekleyin.</p>
      ) : (
        <ul className="divide-y divide-slate-800">
          {rows.slice(0, shown).map((r) => (editing === r.id
            ? <li key={r.id} className="py-4"><RecordForm record={r} onDone={done} onCancel={() => setEditing(null)} /></li>
            : <Record key={r.id} r={r} onEdit={() => setEditing(r.id)} onDelete={() => remove(r)} />))}
        </ul>
      )}
      {rows?.length > shown && <button type="button" onClick={() => setShown((s) => s + 50)} className="btn btn-ghost mt-3">Daha fazla göster ({rows.length - shown})</button>}
      <p className="mt-4 text-xs text-slate-500">{OFFICIAL_NOTE}</p>
    </Panel>
  );
};

export default RecordList;
