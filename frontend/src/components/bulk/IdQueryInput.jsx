import { useEffect, useState } from "react";
import { Search, Plus, ClipboardPaste, Import } from "lucide-react";
import { toast } from "sonner";
import { idApi } from "@/lib/api";
import { Panel, Label } from "@/components/Panel";
import { parseIds, MAX_IDS } from "@/components/bulk/ids";
import { fmt } from "@/lib/api";

const BatchImport = ({ onAdd }) => {
  const [batches, setBatches] = useState([]);
  const [sel, setSel] = useState("");
  useEffect(() => { idApi.get("/batches?limit=10").then(({ data }) => setBatches(data)).catch(() => {}); }, []);
  const load = async () => {
    const { data } = await idApi.get(`/batches/${sel}`);
    onAdd(data.ids.slice(0, MAX_IDS));
  };
  if (!batches.length) return null;
  return (
    <div className="space-y-2 min-w-0">
      <Label>ID Üreteci listesinden aktar</Label>
      <div className="flex gap-2">
        <select data-testid="bulk-batch-select" value={sel} onChange={(e) => setSel(e.target.value)} className="field flex-1 min-w-0 w-full truncate">
          <option value="">Liste seçin…</option>
          {batches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.params.count} ID · {b.params.min_value}–{b.params.max_value} · {new Date(b.created_at).toLocaleString("tr-TR")}
            </option>
          ))}
        </select>
        <button data-testid="bulk-batch-import-button" onClick={load} disabled={!sel} className="btn btn-ghost"><Import className="h-4 w-4" /> Aktar</button>
      </div>
    </div>
  );
};

const IdQueryInput = ({ game, poolTotal, waiting, onAdd, disabled }) => {
  const [single, setSingle] = useState("");
  const [text, setText] = useState("");

  const submit = (value, reset) => {
    const { ids, invalid } = parseIds(value);
    if (invalid.length) toast.warning(`Geçersiz giriş atlandı: ${invalid.slice(0, 5).join(", ")}`);
    if (ids.length) onAdd(ids);
    reset("");
  };

  return (
    <Panel testId="bulk-input-section" title={`${game.label} ID Ekle`} icon={Search} delay={80}
      desc={<>Enter ile ard arda ID ekleyin; aralık için 100-120 yazabilirsiniz{poolTotal ? <> · geçerli ID'ler <span className="font-mono">1–{fmt(poolTotal)}</span></> : ""}</>}>
      {disabled && (
        <p data-testid="bulk-pool-empty" className="mb-4 text-sm text-amber-300">
          {waiting
            ? `${game.label} havuzu hazırlanıyor, birkaç saniye içinde sorgulayabilirsiniz…`
            : `${game.label} havuzu boş. Önce ${game.label} sekmesinden kombinasyon üretin.`}
        </p>
      )}
      <div className="grid lg:grid-cols-2 gap-6 [&>*]:min-w-0">
        <div className="space-y-5 min-w-0">
          <form onSubmit={(e) => { e.preventDefault(); submit(single, setSingle); }} className="space-y-2">
            <Label>Tek ID</Label>
            <div className="flex gap-2">
              <input data-testid="bulk-single-input" value={single} onChange={(e) => setSingle(e.target.value)} disabled={disabled}
                placeholder={game.id === "superloto" ? "Örn. 35140647" : "Örn. 53066"} inputMode="numeric" className="field flex-1 min-w-0 font-mono" autoFocus />
              <button data-testid="bulk-single-add-button" type="submit" disabled={disabled || !single.trim()} className="btn btn-primary">
                <Plus className="h-4 w-4" /> Ekle
              </button>
            </div>
          </form>
          <BatchImport onAdd={onAdd} />
        </div>
        <div className="space-y-2">
          <Label>Toplu yapıştır</Label>
          <textarea data-testid="bulk-paste-textarea" value={text} onChange={(e) => setText(e.target.value)} disabled={disabled} rows={4}
            placeholder={game.id === "superloto" ? "5, 12, 999\n100-120\n35140647" : "5, 12, 999\n100-120\n53066"} className="field w-full min-w-0 max-w-full h-auto py-3 font-mono text-sm resize-y" />
          <button data-testid="bulk-paste-add-button" onClick={() => submit(text, setText)} disabled={disabled || !text.trim()} className="btn btn-ghost">
            <ClipboardPaste className="h-4 w-4" /> Listeye Ekle
          </button>
        </div>
      </div>
    </Panel>
  );
};

export default IdQueryInput;
