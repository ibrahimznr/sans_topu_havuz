import { Sparkles, Loader2, Database, Layers, Trash2 } from "lucide-react";
import { fmt } from "@/lib/api";
import { Label } from "@/components/Panel";

const Stat = ({ label, value, testId }) => (
  <div className="border-l border-slate-800 pl-4">
    <Label>{label}</Label>
    <p data-testid={testId} className="font-mono text-lg sm:text-xl text-slate-100 mt-1 tabular-nums">{value}</p>
  </div>
);

const Hero = ({ stats, onGenerate, generating, onClear, clearing }) => (
  <section className="rise pt-10 sm:pt-14 pb-4" data-testid="hero-section">
    <div className="grid lg:grid-cols-[1.4fr_1fr] gap-10 items-end">
      <div>
        <Label>Kombinasyon Motoru</Label>
        <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-black tracking-tight text-slate-50 mt-3 leading-[1.02]">
          Şans Topu<br /><span className="text-amber-400">Tahmin Üretici</span>
        </h1>
        <p className="text-slate-400 mt-5 max-w-xl leading-relaxed">
          Benzersiz kombinasyonlar üretin, sıra numarasıyla sorgulayın, sayı seçerek filtreleyin ve Excel'e aktarın. Tüm veriler MongoDB'de saklanır.
        </p>
        <button data-testid="generate-all-combinations-button" onClick={onGenerate} disabled={generating || clearing} className="btn btn-primary btn-lg mt-8">
          {generating ? <Loader2 className="h-5 w-5 animate-spin" /> : <Sparkles className="h-5 w-5" />}
          {generating ? "Üretiliyor..." : "278.256 Benzersiz Üret"}
        </button>
      </div>
      <div className="panel p-6 sm:p-7">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2 text-slate-400">
            <Database className="h-4 w-4 text-amber-400" />
            <Label>Toplam Kombinasyon</Label>
          </div>
          <button data-testid="clear-cache-button" onClick={onClear} disabled={clearing || generating || !stats.total_combinations}
            className="btn btn-danger" aria-label="Şans Topu havuzunu temizle" title="Havuzu temizle">
            {clearing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
          </button>
        </div>
        <p data-testid="total-combinations-value" className="font-mono font-bold text-4xl sm:text-5xl text-slate-50 tabular-nums">
          {fmt(stats.total_combinations)}
        </p>
        <div className="grid grid-cols-2 gap-4 mt-6">
          <Stat label="Farklı beşli" value={fmt(stats.unique_five_combos)} testId="unique-fives-value" />
          <Stat label="Son üretim" value={stats.generated_at ? new Date(stats.generated_at).toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short" }) : "—"} testId="generated-at-value" />
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-500 mt-6">
          <Layers className="h-3.5 w-3.5" /> Hedef: 278.256 benzersiz kolon
        </div>
      </div>
    </div>
  </section>
);

export default Hero;
