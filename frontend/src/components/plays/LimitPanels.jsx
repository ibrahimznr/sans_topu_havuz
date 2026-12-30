import { useState } from "react";
import { Download, Gauge, Loader2, PauseCircle, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { downloadBlob, errorText, playApi } from "@/lib/api";
import { useCoupon } from "@/context/CouponContext";
import { Panel } from "@/components/Panel";
import { confirmAction } from "@/components/ConfirmBar";
import { money, parseMoney } from "@/lib/money";
import { fmtMoment, levelText } from "@/lib/plays";

const BREAKS = [{ id: "week", label: "1 hafta" }, { id: "month", label: "1 ay" }, { id: "quarter", label: "3 ay" }];

const useSetting = () => {
  const { applyGuard } = useCoupon();
  const [busy, setBusy] = useState(false);
  const run = async (request, ok) => {
    setBusy(true);
    try {
      const { data } = await request();
      applyGuard(data);
      toast.success(ok(data));
      return true;
    } catch (e) {
      toast.error(errorText(e, "Ayar kaydedilemedi"));
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
};

const LimitPanel = () => {
  const { guard: g } = useCoupon();
  const { busy, run } = useSetting();
  const [text, setText] = useState("");
  const saved = (d) => (d.pending ? `Değişiklik ${fmtMoment(d.pending.at)} tarihinde geçerli olacak` : "Aylık limit kaydedildi");

  const save = async (e) => {
    e.preventDefault();
    const v = parseMoney(text);
    if (!v || Number.isNaN(v)) { toast.error("Limit okunamadı. Örnek: 1.000"); return; }
    const immediate = g.limit == null || v <= g.limit;
    if (immediate && g.spent >= v && !(await confirmAction({ title: `Limit ${money(v)} olsun mu?`, message: "Bu ayki harcamanız bu tutarı buluyor. Yeni kupon oluşturma ay sonuna kadar kapanır ve erken açılamaz.", confirmText: "Limiti Kaydet", tone: "warning" }))) return;
    if (await run(() => playApi.put("/limit", { limit: v }), saved)) setText("");
  };
  const remove = async () => {
    if (await confirmAction({ title: "Aylık limit kaldırılsın mı?", message: "Limit 7 gün sonra kalkar. Bu sürede vazgeçebilirsiniz.", confirmText: "Kaldır", tone: "warning" })) run(() => playApi.put("/limit", { limit: null }), saved);
  };

  return (
    <Panel testId="limit-panel" title="Aylık limit" icon={Gauge} desc="Yalnızca harcamaya göre hesaplanır, kazanç limiti yükseltmez.">
      {g.limit != null && (
        <div className="mb-5">
          <div className="flex justify-between gap-3 text-sm tabular-nums"><span className="text-slate-300">{money(g.spent)}</span><b data-testid="limit-value" className="text-slate-50">{money(g.limit)}</b></div>
          <div role="progressbar" aria-label="Limit kullanımı" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, Math.round(g.percent))} className="mt-2 h-2.5 rounded-full bg-slate-800 overflow-hidden"><div className="h-full rounded-full" style={{ width: `${Math.min(100, g.percent)}%`, background: "var(--plays-spent)" }} /></div>
          <p data-testid="limit-level" className="mt-2 text-sm text-slate-300">{levelText(g) || `Aylık limit kullanımı: %${Math.floor(g.percent)}.`}{g.includes_deleted ? " Bu ay sildiğiniz kayıtlar da hesaba katılır." : ""}</p>
        </div>
      )}
      {g.pending && (
        <div data-testid="limit-pending" className="mb-5 rounded-xl border border-slate-700 bg-slate-950/40 p-3 text-sm text-slate-200">
          <p>{g.pending.limit == null ? "Limit kaldırılacak" : `Limit ${money(g.pending.limit)} olacak`}: {fmtMoment(g.pending.at)}. O zamana kadar şimdiki limit geçerli.</p>
          <button type="button" data-testid="limit-cancel" disabled={busy} onClick={() => run(() => playApi.delete("/limit/pending"), () => "Bekleyen değişiklik iptal edildi")} className="btn btn-ghost mt-3">Değişikliği İptal Et</button>
        </div>
      )}
      <form onSubmit={save} className="flex flex-wrap gap-2">
        <input data-testid="limit-input" inputMode="decimal" autoComplete="off" aria-label="Aylık limit, TL" placeholder={g.limit == null ? "Aylık limit, TL" : "Yeni limit, TL"} value={text} onChange={(e) => setText(e.target.value)} className="field flex-1 min-w-[9rem]" />
        <button type="submit" data-testid="limit-save" disabled={busy || !text.trim()} className="btn btn-primary">{busy && <Loader2 className="h-4 w-4 animate-spin" />} Kaydet</button>
        {g.limit != null && !(g.pending && g.pending.limit == null) && <button type="button" data-testid="limit-remove" disabled={busy} onClick={remove} className="btn btn-ghost">Limiti Kaldır</button>}
      </form>
      <p className="mt-3 text-xs leading-relaxed text-slate-500">Düşürme hemen, artırma ve kaldırma 7 gün sonra geçerli olur. Limit dolunca yeni kupon oluşturma ay sonuna kadar kapanır; oynadığınız kuponları kaydetmeye devam edebilirsiniz.</p>
    </Panel>
  );
};

const BreakPanel = () => {
  const { guard: g } = useCoupon();
  const { busy, run } = useSetting();
  const start = async (b) => {
    if (!(await confirmAction({ title: `${b.label} mola başlasın mı?`, message: "Mola erken bitirilemez. Bu sürede kupon oluşturma, optimize etme ve ID üretme kapalı olur; günlüğünüz ve sonuçlar açık kalır.", confirmText: "Molayı Başlat", tone: "warning" }))) return;
    run(() => playApi.post("/break", { kind: b.id }), (d) => `Mola ${fmtMoment(d.break.until)} tarihine kadar sürecek`);
  };
  return (
    <Panel testId="break-panel" title="Mola modu" icon={PauseCircle} desc="Kupon oluşturma, optimize etme ve ID üretme kapanır. Günlük, geçmiş ve sonuçlar açık kalır.">
      {g.break && <p data-testid="break-active" className="mb-4 text-sm text-slate-100">Molanız sürüyor. Bitiş: <b>{fmtMoment(g.break.until)}</b>. Dilerseniz daha uzun bir mola seçebilirsiniz.</p>}
      <div className="grid grid-cols-3 gap-2">
        {BREAKS.map((b) => <button key={b.id} type="button" data-testid={`break-${b.id}`} disabled={busy} onClick={() => start(b)} className="btn btn-ghost justify-center !px-2">{b.label}</button>)}
      </div>
    </Panel>
  );
};

const DataPanel = () => {
  const { playsChanged } = useCoupon();
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    try {
      const { data } = await playApi.get("/export-all", { responseType: "blob" });
      downloadBlob(data, "harcama_verilerim.xlsx");
    } catch {
      toast.error("Veriler indirilemedi");
    } finally {
      setBusy(false);
    }
  };
  const wipe = async () => {
    if (!(await confirmAction({ title: "Bütün harcama verileriniz silinsin mi?", message: "Tüm harcama ve kazanç kayıtları kalıcı olarak silinir, oynanan kuponlar yeniden taslak olur. Limitiniz ve molanız sürer.", confirmText: "Hepsini Sil" }))) return;
    setBusy(true);
    try {
      const { data } = await playApi.delete("", { params: { confirm: true } });
      toast.success(`${data.deleted} kayıt silindi`);
      playsChanged();
    } catch (e) {
      toast.error(errorText(e, "Veriler silinemedi"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Panel testId="data-panel" title="Verilerim" icon={ShieldCheck} desc="Harcama kayıtlarınızı yalnızca siz görürsünüz. Kupon paylaşma bağlantılarında harcama, kazanç ve limit yer almaz.">
      <div className="flex flex-wrap gap-2">
        <button type="button" data-testid="data-download" disabled={busy} onClick={download} className="btn btn-ghost"><Download className="h-4 w-4" /> Tüm Verimi İndir</button>
        <button type="button" data-testid="data-delete" disabled={busy} onClick={wipe} className="btn btn-danger"><Trash2 className="h-4 w-4" /> Tüm Verimi Sil</button>
      </div>
    </Panel>
  );
};

const LimitPanels = () => {
  const { guard } = useCoupon();
  if (!guard) return null;
  return <><div className="grid lg:grid-cols-2 gap-6 items-start"><LimitPanel /><BreakPanel /></div><DataPanel /></>;
};

export default LimitPanels;
