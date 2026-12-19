import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Sparkles, Loader2, Database, Layers, Search, RotateCcw, ListFilter, Filter, Shuffle, Target, RefreshCw,
  AlertCircle, FileSpreadsheet, Info, Trash2, CheckCircle2, XCircle, Ticket,
} from "lucide-react";
import { superLotoApi as api, fmt, downloadBlob } from "@/lib/api";
import { Panel, Label } from "@/components/Panel";
import { ComboBalls } from "@/components/Ball";
import NumberGrid from "@/components/NumberGrid";
import ComboTable from "@/components/ComboTable";
import { useCoupon, toColumn } from "@/context/CouponContext";
import { confirmAction } from "@/components/ConfirmBar";

// Tabloda seçilen satırları Süper Loto kuponuna ekler (kupona yalnızca sayılar gider, ID gitmez)
const useCouponSelection = (rows) => {
  const [selected, setSelected] = useState(() => new Set());
  const { addColumns } = useCoupon();
  useEffect(() => { setSelected(new Set()); }, [rows]);
  const toggle = (idx) => setSelected((sel) => {
    const next = new Set(sel);
    next.has(idx) ? next.delete(idx) : next.add(idx);
    return next;
  });
  const toggleAll = () => setSelected((sel) => (rows.every((r) => sel.has(r.index)) ? new Set() : new Set(rows.map((r) => r.index))));
  const add = () => {
    const cols = rows.filter((r) => selected.has(r.index)).map((r) => toColumn(r.numbers));
    if (addColumns(cols, "superloto")) setSelected(new Set());
  };
  return { selected, toggle, toggleAll, add };
};

const AddButton = ({ sel, testId }) => (
  <button data-testid={testId} onClick={sel.add} disabled={!sel.selected.size} className="btn btn-primary">
    <Ticket className="h-4 w-4" /> Kupona Ekle{sel.selected.size ? ` (${sel.selected.size})` : ""}
  </button>
);

const FilterResults = ({ result }) => {
  const rows = useMemo(() => (result.found ? result.results : []), [result]);
  const sel = useCouponSelection(rows);
  return (
    <Panel testId="sl-filter-results" title="Filtrelenen Kombinasyonlar" icon={result.found ? CheckCircle2 : XCircle}
      action={(
        <div className="flex flex-wrap items-center gap-2">
          {result.found && <AddButton sel={sel} testId="sl-filter-add-coupon" />}
          <span className="font-mono text-sm text-slate-300 bg-slate-800/70 border border-slate-700 rounded-full px-3 py-1">{fmt(result.total_found)} sonuç</span>
        </div>
      )}>
      <p data-testid="sl-filter-message" className={`text-sm mb-4 ${result.found ? "text-emerald-300" : "text-rose-300"}`}>{result.message}</p>
      {result.found && <ComboTable rows={rows} testId="sl-filter-table" rowPrefix="sl-filter" selected={sel.selected} onToggle={sel.toggle} onToggleAll={sel.toggleAll} />}
    </Panel>
  );
};

// Süper Loto: 1–60 arasından 6 sayı, artı top yok. Çalışma prensibi Şans Topu sayfasıyla aynı.
const TOTAL = 50063860;
const PICK = 6;
const MAX = 60;
const EMPTY = { total_combinations: 0, unique_six_combos: 0, generated_at: null, loading: false };

const pickRandom = (max, count) => {
  const s = new Set();
  while (s.size < count) s.add(1 + Math.floor(Math.random() * max));
  return [...s].sort((a, b) => a - b);
};

const Stat = ({ label, value, testId }) => (
  <div className="border-l border-slate-800 pl-4">
    <Label>{label}</Label>
    <p data-testid={testId} className="font-mono text-lg sm:text-xl text-slate-100 mt-1 tabular-nums">{value}</p>
  </div>
);

const Hero = ({ stats, onGenerate, generating, onClear, clearing }) => (
  <section className="rise pt-10 sm:pt-14 pb-4" data-testid="sl-hero-section">
    <div className="grid lg:grid-cols-[1.4fr_1fr] gap-10 items-end">
      <div>
        <Label>Kombinasyon Motoru</Label>
        <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-black tracking-tight text-slate-50 mt-3 leading-[1.02]">
          Süper Loto<br /><span className="text-amber-400">Tahmin Üretici</span>
        </h1>
        <p className="text-slate-400 mt-5 max-w-xl leading-relaxed">
          1–60 arasından 6 sayının tüm kombinasyonlarını benzersiz olarak üretin, sıra numarasıyla sorgulayın, sayı seçerek filtreleyin ve Excel'e aktarın. Tüm veriler MongoDB'de saklanır.
        </p>
        <button data-testid="sl-generate-button" onClick={onGenerate} disabled={generating || clearing || stats.loading} className="btn btn-primary btn-lg mt-8">
          {generating ? <Loader2 className="h-5 w-5 animate-spin" /> : <Sparkles className="h-5 w-5" />}
          {generating ? "Üretiliyor..." : `${fmt(TOTAL)} Benzersiz Üret`}
        </button>
        {generating && <p className="text-xs text-slate-500 mt-3">50 milyon kolon karıştırılıp kaydediliyor; bu birkaç saniye ile bir dakika arası sürebilir.</p>}
      </div>
      <div className="panel p-6 sm:p-7">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2 text-slate-400">
            <Database className="h-4 w-4 text-amber-400" />
            <Label>Toplam Kombinasyon</Label>
          </div>
          <button data-testid="sl-clear-button" onClick={onClear} disabled={clearing || generating || stats.loading || !stats.total_combinations}
            className="btn btn-danger" aria-label="Süper Loto havuzunu temizle" title="Havuzu temizle">
            {clearing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
          </button>
        </div>
        <p data-testid="sl-total-value" className="font-mono font-bold text-4xl sm:text-5xl text-slate-50 tabular-nums">
          {stats.loading ? <Loader2 className="h-9 w-9 animate-spin text-amber-400" /> : fmt(stats.total_combinations)}
        </p>
        <div className="grid grid-cols-2 gap-4 mt-6">
          <Stat label="Farklı altılı" value={fmt(stats.unique_six_combos)} testId="sl-unique-value" />
          <Stat label="Son üretim" value={stats.generated_at ? new Date(stats.generated_at).toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short" }) : "—"} testId="sl-generated-at" />
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-500 mt-6">
          <Layers className="h-3.5 w-3.5" /> {stats.loading ? (stats.busy ? `Havuz ${stats.busy}…` : "Havuz MongoDB'den yükleniyor…") : `Hedef: ${fmt(TOTAL)} benzersiz kolon · C(60,6)`}
        </div>
      </div>
    </div>
  </section>
);

const IdSearch = ({ total, resetKey }) => {
  const [id, setId] = useState("");
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [lastReset, setLastReset] = useState(resetKey);
  if (lastReset !== resetKey) { setLastReset(resetKey); setResult(null); setId(""); }

  const search = async () => {
    const n = parseInt(id, 10);
    if (isNaN(n) || n <= 0) return toast.error("Lütfen geçerli bir sıra numarası girin");
    if (n > total) return toast.error(`Sıra no ${fmt(total)} veya daha küçük olmalıdır`);
    setLoading(true);
    try {
      const { data } = await api.get(`/combination/${n}`);
      setResult(data);
      toast.success(`#${fmt(n)} numaralı kombinasyon bulundu`);
    } catch (e) {
      toast.error(e.response?.data?.detail || "Kombinasyon bulunamadı");
      setResult(null);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Panel testId="sl-id-search-section" title="Sıra No ile Ara" desc="Kombinasyon sıra numarasını girerek doğrudan getirin" icon={Search} delay={80}>
      <div className="flex flex-col sm:flex-row gap-3">
        <input data-testid="sl-id-search-input" type="number" min={1} value={id} onChange={(e) => setId(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && search()} placeholder={total ? `1 – ${fmt(total)}` : "Önce kombinasyon üretin"} className="field flex-1" />
        <button data-testid="sl-id-search-button" onClick={search} disabled={loading || !total || !id} className="btn btn-primary">
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />} Ara
        </button>
        {result && (
          <button onClick={() => { setId(""); setResult(null); }} className="btn btn-ghost"><RotateCcw className="h-4 w-4" /> Temizle</button>
        )}
      </div>
      {result && (
        <div data-testid="sl-id-search-result" className="mt-6 rounded-xl border border-slate-800 bg-slate-950/50 p-5 pop">
          <Label>#{fmt(result.index)} numaralı kombinasyon</Label>
          <div className="mt-4"><ComboBalls main={result.numbers} size="lg" testIdPrefix="sl-id-result" /></div>
          <code className="inline-block mt-5 font-mono text-sm text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-md px-3 py-1.5">{result.formatted}</code>
        </div>
      )}
    </Panel>
  );
};

const FilterPanel = ({ total, resetKey }) => {
  const [nums, setNums] = useState([]);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [lastReset, setLastReset] = useState(resetKey);
  if (lastReset !== resetKey) { setLastReset(resetKey); setResult(null); }

  const toggle = (n) => setNums((p) => (p.includes(n) ? p.filter((x) => x !== n) : p.length < PICK ? [...p, n].sort((a, b) => a - b) : p));
  const reset = () => { setNums([]); setResult(null); };

  const apply = async () => {
    if (nums.length !== PICK) return toast.error("Lütfen tam olarak 6 sayı seçin");
    setLoading(true);
    try {
      const { data } = await api.post("/filter", { numbers: nums });
      setResult(data);
      data.found ? toast.success(data.message) : toast.info(data.message);
    } catch (e) {
      toast.error(e.response?.data?.detail || "Filtreleme yapılırken hata oluştu");
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <Panel testId="sl-filter-section" title="Kombinasyon Filtreleme" desc="6 sayı seçin; altılının havuzdaki sıra numarası bulunur" icon={ListFilter} delay={140}
        action={<button data-testid="sl-filter-random" onClick={() => setNums(pickRandom(MAX, PICK))} className="btn btn-ghost"><Shuffle className="h-4 w-4" /> Rastgele 6 Seç</button>}>
        <div className="space-y-7">
          <div>
            <div className="flex items-center justify-between mb-3">
              <Label>Sayılar · 1–60</Label>
              <span data-testid="sl-selected-count" className={`font-mono text-xs px-2.5 py-1 rounded-full border ${nums.length === PICK ? "text-blue-200 border-blue-500/50 bg-blue-500/15" : "text-slate-400 border-slate-700"}`}>{nums.length} / {PICK}</span>
            </div>
            <NumberGrid testId="sl-filter-grid" max={MAX} cols="grid-cols-6 min-[400px]:grid-cols-8 sm:grid-cols-10 lg:grid-cols-[repeat(15,minmax(0,1fr))]"
              isSelected={(n) => nums.includes(n)} isDisabled={() => nums.length >= PICK} onToggle={toggle} />
          </div>
          <div className="flex flex-col sm:flex-row gap-3 pt-5 border-t border-slate-800">
            <button data-testid="sl-filter-apply" onClick={apply} disabled={loading || nums.length !== PICK || !total} className="btn btn-primary flex-1 justify-center">
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Filter className="h-4 w-4" />} Filtrele
            </button>
            <button onClick={reset} disabled={!nums.length && !result} className="btn btn-ghost justify-center"><RotateCcw className="h-4 w-4" /> Temizle</button>
          </div>
        </div>
      </Panel>
      {result && <FilterResults result={result} />}
    </>
  );
};

const Samples = ({ total, resetKey }) => {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const sel = useCouponSelection(rows);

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

  useEffect(() => { if (total > 0) load(); else setRows([]); }, [total, resetKey, load]);

  return (
    <Panel testId="sl-samples" title="Örnek Tahminler" desc="Üretilen havuzdan rastgele seçilmiş 5 kolon" icon={Target} delay={200}
      action={(
        <div className="flex flex-wrap gap-2">
          <AddButton sel={sel} testId="sl-samples-add-coupon" />
          <button data-testid="sl-samples-refresh" onClick={load} disabled={loading || !total} className="btn btn-ghost"><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Yeni 5 Kolon</button>
        </div>
      )}>
      {!total ? (
        <div data-testid="sl-samples-empty" className="text-center py-12 text-slate-500">
          <AlertCircle className="h-10 w-10 mx-auto mb-3 text-slate-700" />
          <p>Henüz kombinasyon oluşturulmadı</p>
          <p className="text-sm mt-1">"{fmt(TOTAL)} Benzersiz Üret" butonuna tıklayın</p>
        </div>
      ) : loading && !rows.length ? (
        <div className="flex justify-center py-12"><Loader2 className="h-7 w-7 animate-spin text-amber-400" /></div>
      ) : (
        <ComboTable rows={rows} testId="sl-samples-table" rowPrefix="sl-sample" selected={sel.selected} onToggle={sel.toggle} onToggleAll={sel.toggleAll} />
      )}
    </Panel>
  );
};

const rules = [
  "6 sayı: 1–60 arasından, birbirinden farklı",
  "Artı top yok; sıra önemsiz",
  "Farklı altılı sayısı: C(60,6) = 50.063.860",
  "Her altılı havuzda yalnızca bir kez yer alır (ikiz yok)",
  "Sıra rastgele karıştırılır; yeniden üretim ID'leri değiştirir",
  "Hedef havuz: 50.063.860 benzersiz kolon",
];

const ExportRules = ({ total }) => {
  const [loading, setLoading] = useState(false);
  const exportExcel = async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/export-excel", { responseType: "blob" });
      downloadBlob(data, "super_loto_kombinasyonlari.xlsx");
      toast.success("Excel dosyası indirildi");
    } catch {
      toast.error("Excel indirme hatası");
    } finally {
      setLoading(false);
    }
  };
  return (
    <div className="grid lg:grid-cols-[1fr_1.2fr] gap-6">
      <Panel testId="sl-excel-section" title="Excel'e Aktar" desc="İlk 100.000 kombinasyon .xlsx olarak indirilir" icon={FileSpreadsheet} delay={260}>
        <button data-testid="sl-excel-button" onClick={exportExcel} disabled={loading || !total} className="btn btn-primary w-full justify-center">
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />}
          {loading ? "Hazırlanıyor..." : "Excel Olarak Kaydet"}
        </button>
        <p className="text-xs text-slate-500 mt-3">50 milyon satır Excel'in sayfa sınırını (1.048.576) aştığı için havuzun ilk 100.000 kolonu aktarılır.</p>
      </Panel>
      <Panel testId="sl-rules" title="Süper Loto Kuralları" icon={Info} delay={320}>
        <ul className="grid sm:grid-cols-2 gap-x-6 gap-y-3">
          {rules.map((r, i) => (
            <li key={i} className="flex gap-3 text-sm text-slate-300"><span className="font-mono text-amber-400/80 text-xs mt-0.5">0{i + 1}</span>{r}</li>
          ))}
        </ul>
        <div className="mt-5"><Label>Kombinasyonlar MongoDB'de kalıcı olarak saklanır</Label></div>
      </Panel>
    </div>
  );
};

const SuperLotoPage = () => {
  const [stats, setStats] = useState(EMPTY);
  const [generating, setGenerating] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [resetKey, setResetKey] = useState(0);

  const loadStats = useCallback(async () => {
    try {
      const { data } = await api.get("/stats");
      // Başka bir oturum havuzu üretiyorsa da yükleniyor gibi beklenir
      setStats({ ...data, loading: data.loading || !!data.busy });
    } catch {
      toast.error("Sunucuya bağlanılamadı");
    }
  }, []);

  useEffect(() => { loadStats(); }, [loadStats]);
  // Backend yeniden başlarken havuz arka planda yüklenir; bitene kadar yokla
  useEffect(() => {
    if (!stats.loading) return undefined;
    const t = setTimeout(loadStats, 1500);
    return () => clearTimeout(t);
  }, [stats, loadStats]);

  const generate = async () => {
    if (stats.total_combinations && !(await confirmAction({
      title: "Süper Loto havuzu yeniden üretilsin mi?",
      message: "Tüm sıra numaraları (ID'ler) değişir; eski ID'lerle yapılan sorgular yeni havuzda başka kolonlara denk gelir.",
      confirmText: "Yeniden Üret",
      tone: "warning",
    }))) return;
    setGenerating(true);
    try {
      const { data } = await api.post("/generate", { num_combinations: TOTAL }, { timeout: 600000 });
      toast.success(data.message);
      await loadStats();
      setResetKey((k) => k + 1);
    } catch (e) {
      toast.error(e.response?.data?.detail || "Kombinasyon üretilirken hata oluştu");
    } finally {
      setGenerating(false);
    }
  };

  const clear = async () => {
    if (!(await confirmAction({
      title: "Süper Loto havuzu silinsin mi?",
      message: "50.063.860 kombinasyonun tamamı veritabanından silinir; yeniden üretilen havuzda ID'ler değişir.",
      confirmText: "Havuzu Sil",
    }))) return;
    setClearing(true);
    try {
      const { data } = await api.post("/clear");
      toast.success(data.message);
      setStats(EMPTY);
      setResetKey((k) => k + 1);
    } catch (e) {
      toast.error(e.response?.data?.detail || "Havuz temizlenirken hata oluştu");
    } finally {
      setClearing(false);
    }
  };

  const total = stats.loading ? 0 : stats.total_combinations;

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-20 space-y-6" data-testid="superloto-page">
      <Hero stats={stats} onGenerate={generate} generating={generating} onClear={clear} clearing={clearing} />
      <IdSearch total={total} resetKey={resetKey} />
      <FilterPanel total={total} resetKey={resetKey} />
      <Samples total={total} resetKey={resetKey} />
      <ExportRules total={total} />
    </main>
  );
};

export default SuperLotoPage;
