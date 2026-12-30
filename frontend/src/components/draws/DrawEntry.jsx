import { useState } from "react";
import { PlusCircle, Loader2, ClipboardList } from "lucide-react";
import { toast } from "sonner";
import { Panel, Label } from "@/components/Panel";
import BulkEntry from "@/components/draws/BulkEntry";
import { PrizeFields, prizeError, prizeTexts, prizeValues } from "@/components/plays/PrizeFields";

const today = () => new Date().toISOString().slice(0, 10);

const validate = (game, main, bonus) => {
  const nums = main.map(Number);
  const word = game.bonusMax ? "Ana sayılar" : "Sayılar";
  if (main.some((v) => v === "") || (game.bonusMax && bonus === "")) {
    return game.bonusMax ? `${game.pick} ana sayı ve artı top girilmelidir.` : `${game.pick} sayı girilmelidir.`;
  }
  if (nums.some((n) => !Number.isInteger(n) || n < 1 || n > game.max)) return `${word} 1-${game.max} arasında olmalıdır.`;
  if (new Set(nums).size !== game.pick) return `${word} birbirinden farklı olmalıdır.`;
  if (game.bonusMax) {
    const b = Number(bonus);
    if (!Number.isInteger(b) || b < 1 || b > game.bonusMax) return `Artı top 1-${game.bonusMax} arasında olmalıdır.`;
  }
  return null;
};

const DrawEntry = ({ game, onAdded }) => {
  const empty = () => Array(game.pick).fill("");
  const [date, setDate] = useState(today());
  const [main, setMain] = useState(empty);
  const [bonus, setBonus] = useState("");
  const [loading, setLoading] = useState(false);
  const [prizes, setPrizes] = useState(() => prizeTexts());
  const [bulk, setBulk] = useState(false);
  const error = validate(game, main, bonus);

  const submit = async (e) => {
    e.preventDefault();
    if (error) return toast.error(error);
    const badPrize = game.bonusMax && prizeError(prizes);
    if (badPrize) return toast.error(badPrize);
    setLoading(true);
    try {
      const body = { draw_date: date || null, main_numbers: main.map(Number) };
      if (game.bonusMax) {
        body.bonus_number = Number(bonus);
        const amounts = prizeValues(prizes);
        if (Object.keys(amounts).length) body.prizes = amounts;
      }
      await game.drawApi.post("", body);
      toast.success("Çekiliş kaydedildi");
      setMain(empty());
      setBonus("");
      setPrizes(prizeTexts());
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
    <Panel testId="draw-entry-section" title={`${game.label} Çekiliş Sonucu Gir`} desc={`Tarih, ${game.rule}`} icon={PlusCircle} action={toggle} delay={60}>
      {bulk ? <BulkEntry game={game} onAdded={onAdded} /> : (
        <form onSubmit={submit} className="flex flex-col lg:flex-row lg:flex-wrap lg:items-end gap-4">
          <label className="flex flex-col gap-2"><Label>Tarih</Label>
            <input data-testid="draw-date-input" type="date" value={date} onChange={(e) => setDate(e.target.value)} className="field" />
          </label>
          <div className="flex flex-col gap-2"><Label>{game.bonusMax ? "Ana Sayılar" : `Sayılar · 1–${game.max}`}</Label>
            <div className="flex gap-2">
              {main.map((v, i) => (
                <input key={i} data-testid={`draw-main-input-${i}`} type="number" min={1} max={game.max} value={v} placeholder="–"
                  aria-label={`${i + 1}. sayı`}
                  onChange={(e) => setMain((m) => m.map((x, j) => (j === i ? e.target.value : x)))}
                  className="field ball-input ball-input-main" />
              ))}
            </div>
          </div>
          {game.bonusMax && (
            <div className="flex flex-col gap-2"><Label>Artı</Label>
              <input data-testid="draw-bonus-input" type="number" min={1} max={game.bonusMax} value={bonus} placeholder="+" onChange={(e) => setBonus(e.target.value)} className="field ball-input ball-input-bonus" />
            </div>
          )}
          {game.bonusMax && (
            <details data-testid="draw-prizes" className="lg:order-last lg:basis-full">
              <summary className="cursor-pointer text-sm font-semibold text-slate-300">İkramiye tutarları (isteğe bağlı)</summary>
              <div className="mt-3"><PrizeFields texts={prizes} onChange={setPrizes} testPrefix="draw-prize" /></div>
            </details>
          )}
          <button data-testid="draw-submit-button" type="submit" disabled={loading || !!error} className="btn btn-primary btn-lg lg:ml-auto justify-center">
            {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : <PlusCircle className="h-5 w-5" />} Kaydet & Eşleştir
          </button>
        </form>
      )}
    </Panel>
  );
};

export default DrawEntry;
