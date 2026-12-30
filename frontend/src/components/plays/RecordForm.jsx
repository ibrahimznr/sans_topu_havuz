import { useState } from "react";
import { Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { errorText, playApi } from "@/lib/api";
import { money, moneyInput, parseMoney } from "@/lib/money";
import { useCoupon } from "@/context/CouponContext";
import { FILLS_TEXT, PLAY_GAMES, fillsLimit, todayTR } from "@/lib/plays";

const Field = ({ label, children }) => <label className="block min-w-0"><span className="block text-xs font-semibold text-slate-400 mb-1.5">{label}</span>{children}</label>;

// Elle harcama/kazanç girişi ve kayıt düzenleme. record yoksa yeni elle kayıt açılır.
const RecordForm = ({ record, onDone, onCancel }) => {
  const manual = !record || record.kind === "manual";
  const [f, setF] = useState(() => ({
    game: record?.game || "kazikazan", game_name: record?.game === "diger" ? record.game_label : "", name: record?.name || "",
    date: record?.date || todayTR(), column_count: record?.column_count ?? "", paid: moneyInput(record?.paid), won: record?.auto && !record.won_override ? "" : moneyInput(record?.won),
  }));
  const { guard } = useCoupon();
  const extra = (parseMoney(f.paid) || 0) - (record && record.date.slice(0, 7) === guard?.month ? record.paid : 0);
  // Boş bırakılan Şans Topu kazancı çekilişten gelir; biliniyorsa farkta o kullanılır
  const paidNow = parseMoney(f.paid);
  const wonNow = f.won.trim() ? parseMoney(f.won) : record?.auto && f.date === record.date ? record.auto_won : null;
  const net = [paidNow, wonNow].some((v) => v == null || Number.isNaN(v)) ? null : (Math.round(wonNow * 100) - Math.round(paidNow * 100)) / 100;
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    const paid = parseMoney(f.paid || (manual ? "0" : ""));
    const won = parseMoney(f.won);
    if (paid == null || Number.isNaN(paid) || Number.isNaN(won)) { toast.error("Tutar okunamadı. Örnek: 150 ya da 70,95"); return; }
    const body = { date: f.date, paid, won };
    if (manual) Object.assign(body, { game: f.game, game_name: f.game === "diger" ? f.game_name : null, name: f.name || null, column_count: f.column_count ? Number(f.column_count) : null });
    setBusy(true);
    try {
      const { data } = record ? await playApi.put(`/${record.id}`, body) : await playApi.post("", body);
      toast.success(record ? "Kayıt güncellendi" : "Kayıt eklendi");
      onDone(data);
    } catch (err) {
      toast.error(errorText(err, "Kayıt kaydedilemedi"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} data-testid="record-form" className="rounded-xl border border-slate-700 bg-slate-950/40 p-4 space-y-4">
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {manual && <Field label="Oyun"><select data-testid="record-game" className="field w-full" value={f.game} onChange={set("game")}>{PLAY_GAMES.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}</select></Field>}
        {manual && f.game === "diger" && <Field label="Oyunun adı"><input data-testid="record-game-name" required maxLength={40} className="field w-full" value={f.game_name} onChange={set("game_name")} /></Field>}
        <Field label="Tarih"><input data-testid="record-date" type="date" required className="field w-full" value={f.date} onChange={set("date")} /></Field>
        <Field label="Harcanan (TL)"><input data-testid="record-paid" inputMode="decimal" autoComplete="off" required={!manual} className="field w-full" value={f.paid} onChange={set("paid")} /></Field>
        <Field label="Kazanılan (TL)"><input data-testid="record-won" inputMode="decimal" autoComplete="off" placeholder={record?.auto ? "Boşsa çekilişten hesaplanır" : "Belli değilse boş bırakın"} className="field w-full" value={f.won} onChange={set("won")} /></Field>
        {manual && <Field label="Kolon ya da bilet adedi"><input data-testid="record-columns" type="number" min={1} max={10000} placeholder="İsteğe bağlı" className="field w-full" value={f.column_count} onChange={set("column_count")} /></Field>}
        {manual && <Field label="Not"><input data-testid="record-name" maxLength={80} placeholder="İsteğe bağlı" className="field w-full" value={f.name} onChange={set("name")} /></Field>}
      </div>
      {manual && <p className="text-xs text-slate-500">Kazanç yoksa 0 yazın. Boş bırakırsanız kayıt “kazanç girilmedi” olarak bekler.</p>}
      {record?.auto && <p className="text-xs text-slate-500">Kazandığınız tutarı yazarsanız o geçerli olur, kazanç yoksa 0 yazın. Boş bırakırsanız kayıtlı çekilişten hesaplanır{record.auto_won != null ? ` (${money(record.auto_won)})` : ""}.</p>}
      {net != null && <p data-testid="record-net" className="text-sm text-slate-300">Net: <b className="text-slate-50 tabular-nums">{money(net)}</b></p>}
      {fillsLimit(guard, f.date, extra) && <p className="text-xs text-amber-300">{FILLS_TEXT}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={onCancel} className="btn btn-ghost">Vazgeç</button>
        <button type="submit" data-testid="record-save" disabled={busy} className="btn btn-primary">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Kaydet</button>
      </div>
    </form>
  );
};

export default RecordForm;
