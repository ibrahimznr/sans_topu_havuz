import { useState } from "react";
import { Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { drawApi, errorText } from "@/lib/api";
import { moneyInput, parseMoney } from "@/lib/money";
import { PRIZE_TIERS, tierLabel } from "@/lib/plays";

export const prizeTexts = (prizes) => Object.fromEntries(PRIZE_TIERS.map((t) => [t, moneyInput(prizes?.[t])]));
export const prizeError = (texts) => {
  const bad = PRIZE_TIERS.find((t) => Number.isNaN(parseMoney(texts[t])));
  return bad ? `${tierLabel(bad)} ikramiyesi okunamadı. Örnek: 70,95` : null;
};
// Yalnızca girilen tutarlar; boş kategori "bekleniyor" kalır
export const prizeValues = (texts) => Object.fromEntries(PRIZE_TIERS.map((t) => [t, parseMoney(texts[t])]).filter(([, v]) => v != null));

export const PrizeFields = ({ texts, onChange, testPrefix = "prize" }) => (
  <div>
    <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-9 gap-2">
      {PRIZE_TIERS.map((t) => (
        <label key={t} className="min-w-0">
          <span className="block text-xs font-mono font-semibold text-slate-400 mb-1">{tierLabel(t)}</span>
          <input data-testid={`${testPrefix}-${t}`} inputMode="decimal" autoComplete="off" placeholder="TL" value={texts[t]} onChange={(e) => onChange({ ...texts, [t]: e.target.value })} className="field w-full !px-2 text-sm" />
        </label>
      ))}
    </div>
    <p className="mt-2 text-xs text-slate-500">Kişi başı ikramiye, TL. Boş bıraktığınız kategori “ikramiye tutarı bekleniyor” görünür.</p>
  </div>
);

// Kayıtlı çekilişin ikramiye tutarlarını sonradan girme ya da düzeltme
export const PrizeEditor = ({ draw, onSaved }) => {
  const [texts, setTexts] = useState(() => prizeTexts(draw.prizes));
  const [busy, setBusy] = useState(false);
  const save = async (e) => {
    e.preventDefault();
    const bad = prizeError(texts);
    if (bad) { toast.error(bad); return; }
    setBusy(true);
    try {
      const { data } = await drawApi.put(`/${draw.id}/prizes`, { prizes: prizeValues(texts) });
      toast.success("İkramiye tutarları kaydedildi");
      onSaved(data.prizes);
    } catch (err) {
      toast.error(errorText(err, "İkramiye tutarları kaydedilemedi"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={save} data-testid={`prize-editor-${draw.id}`} className="border-t border-slate-800 p-4 space-y-3">
      <PrizeFields texts={texts} onChange={setTexts} />
      <button type="submit" data-testid="prize-save" disabled={busy} className="btn btn-primary">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Tutarları Kaydet</button>
    </form>
  );
};
