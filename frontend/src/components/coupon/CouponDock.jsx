import { useState } from "react";
import { Ticket, X, Trash2, Save, Loader2, FilePlus2, LogOut, FolderOpen, UserRound, Share2, Copy, Check, Link2Off, ScanLine, WandSparkles, Lock, Undo2, CheckCheck } from "lucide-react";
import { toast } from "sonner";
import { errorText, shareUrl } from "@/lib/api";
import { Ball, ComboBalls } from "@/components/Ball";
import { useCoupon, columnKey, MAX_COLUMNS } from "@/context/CouponContext";
import { GAMES, GAME_IDS, gameOf } from "@/lib/games";
import ResultTab, { PlayedResult } from "@/components/coupon/ResultTab";
import PlayPanel from "@/components/coupon/PlayPanel";
import ImportTab from "@/components/coupon/ImportTab";
import OptimizeTab from "@/components/coupon/OptimizeTab";
import { BonusControls, BonusPicker, CouponReport } from "@/components/coupon/BonusPanel";
import ExportButtons from "@/components/coupon/ExportButtons";
import { useSite } from "@/context/SiteContext";
import { legalUrl } from "@/lib/site";
import { confirmAction } from "@/components/ConfirmBar";
import { fmtDay } from "@/components/coupon/ResultTab";
import { money } from "@/lib/money";
import { BlockNotice } from "@/components/plays/GuardNotice";

const fmtDate = (iso) => new Date(iso).toLocaleString("tr-TR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

export const AuthForm = ({ onDone, onCancel, purpose = "Taslak kuponlarınızı hesabınıza kaydetmek için" }) => {
  const { authenticate } = useCoupon();
  const [mode, setMode] = useState("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const { legal, settings } = useSite();
  const texts = legal.filter((l) => l.kind === "aydinlatma" || l.kind === "sozlesme");
  const [accepted, setAccepted] = useState({}); // tür → onaylanan sürüm
  const closed = mode === "register" && !settings.registration_open;

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await authenticate(mode, mode === "register" ? { email, password, name: name || null, accepted } : { email, password });
      setPassword("");
      onDone?.();
    } catch (err) {
      toast.error(errorText(err, mode === "register" ? "Hesap oluşturulamadı" : "Giriş yapılamadı"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form data-testid="coupon-auth-form" onSubmit={submit} className="space-y-3">
      <div className="coupon-bubble coupon-bubble-in text-sm text-slate-300">
        {purpose} {mode === "register" ? "hesap oluşturun" : "giriş yapın"}.
      </div>
      <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-900/70 border border-slate-800 text-xs font-semibold">
        {[["login", "Giriş Yap"], ["register", "Kayıt Ol"]].map(([m, t]) => (
          <button key={m} type="button" data-testid={`coupon-auth-mode-${m}`} onClick={() => setMode(m)}
            className={`py-1.5 rounded-md transition-colors ${mode === m ? "bg-amber-500 text-ink" : "text-slate-400 hover:text-slate-200"}`}>{t}</button>
        ))}
      </div>
      {mode === "register" && (
        <input data-testid="coupon-auth-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ad (isteğe bağlı)" maxLength={80} className="field w-full" autoComplete="name" />
      )}
      <input data-testid="coupon-auth-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="E-posta" className="field w-full" autoComplete="email" />
      <input data-testid="coupon-auth-password" type="password" required minLength={mode === "register" ? 8 : 1} value={password} onChange={(e) => setPassword(e.target.value)}
        placeholder={mode === "register" ? "Şifre (en az 8 karakter)" : "Şifre"} className="field w-full" autoComplete={mode === "register" ? "new-password" : "current-password"} />
      {mode === "register" && texts.map((t) => (
        <label key={t.kind} className="flex items-start gap-2 text-xs text-slate-300 leading-relaxed">
          <input type="checkbox" required data-testid={`coupon-auth-accept-${t.kind}`} checked={accepted[t.kind] === t.version} className="mt-0.5 h-4 w-4 accent-amber-500 shrink-0"
            onChange={(e) => setAccepted((a) => ({ ...a, [t.kind]: e.target.checked ? t.version : 0 }))} />
          <span><a href={legalUrl(t.kind)} target="_blank" rel="noreferrer" className="font-semibold text-amber-300 underline underline-offset-2">{t.title}</a> metnini {t.kind === "aydinlatma" ? "okudum." : "okudum ve kabul ediyorum."}</span>
        </label>
      ))}
      {closed && <p className="text-sm text-amber-300" data-testid="coupon-auth-closed">Yeni üyelik şu anda kapalı.</p>}
      <div className="flex gap-2">
        {onCancel && <button type="button" onClick={onCancel} className="btn btn-ghost flex-1 justify-center">Vazgeç</button>}
        <button data-testid="coupon-auth-submit" type="submit" disabled={busy || closed} className="btn btn-primary flex-1 justify-center">
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} {mode === "register" ? "Kayıt Ol" : "Giriş Yap"}
        </button>
      </div>
    </form>
  );
};

// Açık kupon ve sonuç hangi oyuna ait: her oyunun ayrı açık kuponu vardır
const GameBar = () => {
  const { game, setGame, coupons } = useCoupon();
  return (
    <div className="grid grid-cols-2 gap-1 p-1 mx-3 mt-3 rounded-lg bg-slate-900/70 border border-slate-800 text-xs font-semibold" data-testid="coupon-game-switch">
      {GAME_IDS.map((id) => {
        const g = GAMES[id];
        const on = game === id;
        return (
          <button key={id} type="button" data-testid={`coupon-game-${id}`} onClick={() => setGame(id)} aria-pressed={on}
            className={`flex items-center justify-center gap-1.5 py-1.5 rounded-md transition-colors ${on ? "bg-amber-500 text-ink" : "text-slate-400 hover:text-slate-200"}`}>
            <g.icon className="h-3.5 w-3.5" />{g.short}
            <span className={`font-mono ${on ? "text-ink/70" : "text-slate-500"}`}>{coupons[id].columns.length}</span>
          </button>
        );
      })}
    </div>
  );
};

const DraftTab = ({ onNeedAuth, onImport, onOptimize }) => {
  const { user, draft, removeColumn, setName, newDraft, saveDraft, saving, guard, game: gameId } = useCoupon();
  const game = gameOf(gameId);
  const blocked = !!guard?.create_block;
  const n = draft.columns.length;
  const [picking, setPicking] = useState(null); // artı topu seçilen kolon

  const save = () => (user ? saveDraft() : onNeedAuth());
  const clear = async () => {
    if (n && !(await confirmAction({ title: "Kupondaki tüm kolonlar çıkarılsın mı?", message: `${n} kolon açık kupondan çıkarılır.`, confirmText: "Temizle" }))) return;
    newDraft();
  };
  const fresh = async () => {
    if (n && draft.id && !(await confirmAction({ title: "Yeni boş kupon açılsın mı?", message: "Açık kupondaki kaydedilmemiş değişiklikler kaybolur.", confirmText: "Yeni Kupon", tone: "warning" }))) return;
    newDraft();
  };

  return (
    <>
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-2.5" data-testid="coupon-columns">
        {draft.id && (
          <p className="text-[11px] text-center text-slate-500">Kayıtlı taslak düzenleniyor · <span className="text-slate-300">{draft.name}</span></p>
        )}
        <BlockNotice />
        {!!game.bonusMax && <button type="button" data-testid="coupon-optimize-open" disabled={blocked} onClick={onOptimize} className="btn btn-ghost w-full justify-center text-sm"><WandSparkles className="h-4 w-4 text-amber-400" /> Optimize Kupon Oluştur</button>}
        {!!game.bonusMax && <BonusControls />}
        {!!game.bonusMax && n > 0 && <CouponReport columns={draft.columns} />}
        {n === 0 ? (
          <div className="coupon-bubble coupon-bubble-in text-sm text-slate-300 leading-relaxed" data-testid="coupon-empty">
            {game.label} kuponunuz boş. {game.id === "superloto"
              ? <><b className="text-slate-100">Süper Loto</b> sayfasında örnek ya da filtre sonucundan kolon seçip</>
              : <><b className="text-slate-100">Toplu ID Sorgu</b> ya da <b className="text-slate-100">Şans Topu</b> sayfasında kolonları seçip</>} <b className="text-amber-300">Kupona Ekle</b>'ye basın.
            <button type="button" data-testid="coupon-import-empty" disabled={blocked} onClick={onImport} className="btn btn-ghost mt-3 w-full justify-center"><ScanLine className="h-4 w-4" /> Dosyadan ya da fotoğraftan aktar</button>
          </div>
        ) : draft.columns.map((c, i) => (
          <div key={columnKey(c)} data-testid={`coupon-column-${i}`} className="coupon-bubble coupon-bubble-out">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[11px] text-slate-500 w-5 shrink-0 text-right">{i + 1}</span>
            <div className="flex-1 min-w-0 flex items-center flex-wrap gap-1">
              <ComboBalls main={c.main_numbers} bonus={game.bonusMax ? null : c.bonus_number} size="xs" />
              {!!game.bonusMax && (
                <>
                  <span className="text-slate-500 font-mono text-xs">+</span>
                  <button type="button" data-testid={`coupon-bonus-${i}`} onClick={() => setPicking(picking === columnKey(c) ? null : columnKey(c))} aria-expanded={picking === columnKey(c)}
                    aria-label={`${i + 1}. kolonun artı topu ${c.bonus_number}, değiştir`} title="Artı topu değiştir" className="rounded-full hover:ring-2 hover:ring-amber-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"><Ball n={c.bonus_number} bonus size="xs" /></button>
                  {c.bonus_by && <span data-testid={`coupon-bonus-tag-${i}`} title={`Havuzdaki artı top: ${c.source_bonus}`} className="ml-0.5 rounded px-1 py-0.5 bg-slate-800 text-[10px] font-semibold text-slate-300">{c.bonus_by === "elle" ? "elle" : "dengelendi"}</span>}
                </>
              )}
            </div>
            <button onClick={() => removeColumn(columnKey(c))} className="p-1 rounded text-slate-500 hover:text-rose-400 shrink-0" aria-label="Kolonu çıkar" data-testid={`coupon-remove-${i}`}>
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          {picking === columnKey(c) && !!game.bonusMax && <BonusPicker columns={draft.columns} index={i} onDone={() => setPicking(null)} />}
          </div>
        ))}
      </div>
      <div className="border-t border-slate-800 p-3 space-y-2 bg-slate-950/60">
        <div className="flex gap-2">
          <input data-testid="coupon-name-input" value={draft.name} onChange={(e) => setName(e.target.value)} maxLength={80}
            placeholder="Kupon adı (isteğe bağlı)" className="field flex-1 min-w-0 text-sm" />
          <button data-testid="coupon-save-button" onClick={save} disabled={!n || saving || (blocked && !draft.id)} className="btn btn-primary shrink-0" title={user ? "" : "Kaydetmek için giriş yapın"}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} {draft.id ? "Güncelle" : "Kaydet"}
          </button>
        </div>
        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
          <button type="button" data-testid="coupon-import-open" disabled={blocked} onClick={onImport} title="PDF, PNG, JPG ya da fotoğraftan kupon aktar"
            className="inline-flex items-center gap-1 h-7 px-2 rounded-md border border-slate-700 bg-slate-900/70 font-semibold text-slate-300 hover:border-amber-500 hover:text-amber-300 disabled:opacity-40"><ScanLine className="h-3.5 w-3.5" /> İçe aktar</button>
          <span className="ml-auto">Dışa aktar</span>
          <ExportButtons disabled={!n} onNeedAuth={onNeedAuth} testId="coupon-export" />
        </div>
        <div className="flex items-center justify-between text-[11px] text-slate-500">
          <span data-testid="coupon-count">{n} / {MAX_COLUMNS} kolon</span>
          <div className="flex gap-3">
            <button data-testid="coupon-new-button" onClick={fresh}
              className="inline-flex items-center gap-1 hover:text-slate-200"><FilePlus2 className="h-3.5 w-3.5" /> Yeni</button>
            <button data-testid="coupon-clear-button" onClick={clear} disabled={!n} className="inline-flex items-center gap-1 hover:text-rose-300 disabled:opacity-40"><Trash2 className="h-3.5 w-3.5" /> Temizle</button>
          </div>
        </div>
      </div>
    </>
  );
};

export const copyText = async (text) => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Pano izni yoksa (http, eski tarayıcı) geçici alanla kopyala
    const ta = Object.assign(document.createElement("textarea"), { value: text });
    ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
};

// Kayıtlı kuponun salt okunur paylaşım bağlantısı
const ShareRow = ({ c }) => {
  const { shareDraft, unshareDraft } = useCoupon();
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const url = c.share_token ? shareUrl(c.share_token) : null;

  const copy = async (link) => {
    if (await copyText(link)) {
      setCopied(true);
      toast.success("Paylaşım bağlantısı kopyalandı");
      setTimeout(() => setCopied(false), 1800);
    } else toast.error("Bağlantı kopyalanamadı; elle seçip kopyalayın");
  };
  const share = async () => {
    setBusy(true);
    const token = await shareDraft(c);
    setBusy(false);
    if (token) copy(shareUrl(token));
  };
  const unshare = async () => {
    if (!(await confirmAction({ title: `"${c.name}" paylaşımı kaldırılsın mı?`, message: "Bağlantıyı alanlar kuponu artık göremez.", confirmText: "Paylaşımı Kaldır", tone: "warning" }))) return;
    setBusy(true);
    await unshareDraft(c);
    setBusy(false);
  };

  if (!url) {
    return (
      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="text-[11px] text-slate-500">Paylaşılmadı</span>
        <button type="button" data-testid={`coupon-share-${c.id}`} onClick={share} disabled={busy}
          className="inline-flex items-center gap-1 h-7 px-2 rounded-md border border-slate-700 bg-slate-900/70 text-[11px] font-semibold text-slate-300 hover:border-amber-500 hover:text-amber-300 disabled:opacity-40">
          {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Share2 className="h-3 w-3" />}Bağlantı oluştur
        </button>
      </div>
    );
  }
  return (
    <div className="mt-2 space-y-1.5" data-testid={`coupon-shared-${c.id}`}>
      <p className="text-[11px] text-emerald-300/90 flex items-center gap-1"><Share2 className="h-3 w-3" />Paylaşılıyor · bağlantıyı alan herkes görebilir, değiştiremez</p>
      <div className="flex items-center gap-1">
        <input readOnly value={url} onFocus={(e) => e.target.select()} data-testid={`coupon-share-url-${c.id}`}
          className="flex-1 min-w-0 h-7 px-2 rounded-md border border-slate-700 bg-slate-950 text-[11px] font-mono text-slate-300" aria-label="Paylaşım bağlantısı" />
        <button type="button" data-testid={`coupon-share-copy-${c.id}`} onClick={() => copy(url)} title="Bağlantıyı kopyala" aria-label="Bağlantıyı kopyala"
          className="h-7 w-7 inline-flex items-center justify-center rounded-md border border-slate-700 text-slate-300 hover:border-amber-500 hover:text-amber-300">
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
        </button>
        <button type="button" data-testid={`coupon-unshare-${c.id}`} onClick={unshare} disabled={busy} title="Paylaşımı kaldır" aria-label="Paylaşımı kaldır"
          className="h-7 w-7 inline-flex items-center justify-center rounded-md border border-slate-700 text-slate-400 hover:border-rose-500 hover:text-rose-400 disabled:opacity-40">
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Link2Off className="h-3.5 w-3.5" />}
        </button>
      </div>
    </div>
  );
};

// Oynanan kupon: tarih, ödenen tutar, işareti geri alma ve grubun ortak karnesi
const PlayedRow = ({ c, drafts, onResult }) => {
  const { unmarkPlayed } = useCoupon();
  const [report, setReport] = useState(false);
  const p = c.play;
  if (!p) return null;
  const mates = p.group_id ? drafts.filter((d) => d.play?.group_id === p.group_id) : [];
  const undo = async () => {
    if (await confirmAction({ title: `"${c.name}" oynandı işareti geri alınsın mı?`, message: `${money(p.paid)} harcama kaydı günlükten silinir, kupon yeniden düzenlenebilir.`, confirmText: "Geri Al", tone: "warning" })) unmarkPlayed(c);
  };
  return (
    <div className="mt-2.5 pt-2.5 border-t border-slate-800 space-y-2" data-testid={`coupon-played-${c.id}`}>
      <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-200"><Lock className="h-3.5 w-3.5 text-amber-400 shrink-0" /> Oynandı · {fmtDay(p.date)} · {money(p.paid)}</p>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-semibold">
        <button type="button" data-testid={`coupon-played-result-${c.id}`} onClick={onResult} className="text-amber-400 hover:text-amber-300">Sonucu gör</button>
        <button type="button" data-testid={`coupon-unplay-${c.id}`} onClick={undo} className="inline-flex items-center gap-1 text-slate-400 hover:text-amber-300"><Undo2 className="h-3.5 w-3.5" /> İşareti geri al</button>
        {mates.length > 1 && !!gameOf(c.game).bonusMax && <button type="button" data-testid={`coupon-group-report-${c.id}`} aria-expanded={report} onClick={() => setReport(!report)} className="text-slate-400 hover:text-amber-300">{p.group_name} karnesi ({mates.length} kupon)</button>}
      </div>
      {report && <CouponReport columns={mates.flatMap((d) => d.columns)} cost={mates.reduce((s, d) => s + d.play.paid, 0)} balance />}
    </div>
  );
};

const SavedTab = ({ onOpened, onPlay, onResult }) => {
  const { drafts, coupons, openDraft, deleteDraft } = useCoupon();
  const [picked, setPicked] = useState(null); // null: tek tek; dizi: birlikte işaretlenecek kuponlar
  const waiting = drafts.filter((c) => c.status !== "oynandi");
  const pickedGame = picked?.length ? gameOf(drafts.find((c) => c.id === picked[0])?.game).id : null;
  const toggle = (id) => setPicked((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  if (!drafts.length) return <div className="flex-1 p-4"><div className="coupon-bubble coupon-bubble-in text-sm text-slate-300">Henüz kayıtlı taslak kuponunuz yok.</div></div>;

  const open = async (c) => {
    const busy = coupons[gameOf(c.game).id];
    if (busy.columns.length && busy.id !== c.id
      && !(await confirmAction({ title: `"${c.name}" açılsın mı?`, message: `Açık ${gameOf(c.game).label} kuponundaki kaydedilmemiş değişiklikler kaybolur.`, confirmText: "Aç", tone: "warning" }))) return;
    openDraft(c);
    onOpened();
  };
  const remove = async (c) => {
    if (await confirmAction({ title: `"${c.name}" taslağı silinsin mi?`, message: "Kayıtlı taslak kalıcı olarak silinir; paylaşım bağlantısı da çalışmaz.", confirmText: "Sil" })) deleteDraft(c);
  };

  return (
    <>
    <div className="flex-1 overflow-y-auto p-3 space-y-2" data-testid="coupon-saved-list">
      {waiting.length > 1 && (picked
        ? <p className="px-1 text-xs text-slate-400">Birlikte oynadığınız kuponları seçin (aynı oyun, en fazla 10).</p>
        : <button type="button" data-testid="coupon-pick-many" onClick={() => setPicked([])} className="btn btn-ghost w-full justify-center text-sm"><CheckCheck className="h-4 w-4 text-amber-400" /> Birden Fazla Kuponu İşaretle</button>)}
      {drafts.map((c) => (
        <div key={c.id} data-testid={`coupon-saved-${c.id}`} className={`rounded-xl border p-3 ${coupons[gameOf(c.game).id].id === c.id ? "border-amber-500/60 bg-amber-500/5" : "border-slate-800 bg-slate-900/60"}`}>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-100 truncate">
                {picked && c.status !== "oynandi" && <input type="checkbox" data-testid={`coupon-pick-${c.id}`} aria-label={`${c.name} kuponunu seç`} checked={picked.includes(c.id)} onChange={() => toggle(c.id)}
                  disabled={!picked.includes(c.id) && (picked.length >= 10 || (!!pickedGame && pickedGame !== gameOf(c.game).id))} className="mr-2 h-4 w-4 align-[-2px] accent-amber-500" />}
                {c.name}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5 flex-wrap">
                <span data-testid={`coupon-saved-game-${c.id}`} className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 bg-slate-800 text-slate-300">{(() => { const G = gameOf(c.game); return <><G.icon className="h-3 w-3" />{G.short}</>; })()}</span>
                {c.columns.length} kolon · {c.status === "oynandi" ? "Oynandı" : "Taslak"} · {fmtDate(c.updated_at)}
              </p>
            </div>
            <div className="flex gap-1 shrink-0">
              <button onClick={() => open(c)} className="p-1.5 rounded-md text-slate-400 hover:text-amber-300 hover:bg-slate-800" aria-label={c.status === "oynandi" ? "Kopyasını aç" : "Taslağı aç"} title={c.status === "oynandi" ? "Kopyasını aç" : "Aç ve düzenle"}><FolderOpen className="h-4 w-4" /></button>
              {c.status !== "oynandi" && <button onClick={() => remove(c)} className="p-1.5 rounded-md text-slate-400 hover:text-rose-400 hover:bg-slate-800" aria-label="Taslağı sil" title="Sil"><Trash2 className="h-4 w-4" /></button>}
            </div>
          </div>
          <div className="mt-2 space-y-1">
            {c.columns.slice(0, 2).map((x) => <ComboBalls key={columnKey(x)} main={x.main_numbers} bonus={x.bonus_number} size="xs" />)}
            {c.columns.length > 2 && <p className="text-[11px] text-slate-500">+{c.columns.length - 2} kolon daha</p>}
          </div>
          <div className="mt-2.5 pt-2.5 border-t border-slate-800 flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">İndir</span>
            <ExportButtons coupon={c} testId={`coupon-saved-export-${c.id}`} />
          </div>
          <ShareRow c={c} />
          {c.status === "oynandi" ? <PlayedRow c={c} drafts={drafts} onResult={() => onResult(c)} /> : !picked && (
            <button type="button" data-testid={`coupon-play-${c.id}`} onClick={() => onPlay([c])} className="btn btn-ghost mt-2.5 w-full justify-center text-sm"><Check className="h-4 w-4" /> Oynandı Olarak İşaretle</button>
          )}
        </div>
      ))}
    </div>
    {picked && (
      <div className="flex gap-2 border-t border-slate-800 p-3 bg-slate-950/60">
        <button type="button" onClick={() => setPicked(null)} className="btn btn-ghost">Vazgeç</button>
        <button type="button" data-testid="coupon-pick-done" disabled={!picked.length} onClick={() => onPlay(drafts.filter((c) => picked.includes(c.id)))} className="btn btn-primary flex-1 justify-center">Seçilenleri İşaretle ({picked.length})</button>
      </div>
    )}
    </>
  );
};

const CouponDock = ({ onTab }) => {
  const { user, logout, draft, drafts, open, setOpen, coupons } = useCoupon();
  const [tab, setTab] = useState("draft");
  const [authFor, setAuthFor] = useState(null); // "save" | "saved" | "login"
  const [importing, setImporting] = useState(false);
  const [optimizing, setOptimizing] = useState(false);
  const [playing, setPlaying] = useState(null); // oynandı olarak işaretlenecek kuponlar
  const [viewing, setViewing] = useState(null); // sonucu görüntülenen oynanmış kupon
  const n = draft.columns.length;
  const totalCols = GAME_IDS.reduce((s, g) => s + coupons[g].columns.length, 0);

  const showSaved = () => (user ? setTab("saved") : setAuthFor("saved"));

  return (
    <>
      {open && (
        <section data-testid="coupon-dock" role="dialog" aria-label="Kupon"
          className="coupon-dock fixed z-50 inset-x-2 bottom-2 sm:inset-x-auto sm:right-6 sm:bottom-24 sm:w-[23rem] max-h-[80vh] sm:max-h-[min(36rem,calc(100vh-8rem))] flex flex-col rounded-2xl border border-slate-700/80 bg-dock shadow-2xl shadow-black/60 overflow-hidden">
          <header className="flex items-center gap-3 px-4 py-3 bg-gradient-to-r from-amber-500/15 to-transparent border-b border-slate-800">
            <div className="h-9 w-9 rounded-full bg-amber-500 text-ink flex items-center justify-center shrink-0"><Ticket className="h-4 w-4" /></div>
            <div className="flex-1 min-w-0">
              <p className="font-display font-bold text-slate-50 leading-tight">Kuponum</p>
              <p className="text-[11px] text-slate-400 truncate" data-testid="coupon-user">
                {user ? <>{user.name || user.email}</> : "Giriş yapılmadı"}
              </p>
            </div>
            {user ? (
              <button data-testid="coupon-logout-button" onClick={() => logout("Çıkış yapıldı")} className="p-2 rounded-md text-slate-400 hover:text-slate-100" aria-label="Çıkış yap" title="Çıkış yap"><LogOut className="h-4 w-4" /></button>
            ) : (
              <button data-testid="coupon-login-button" onClick={() => setAuthFor("login")} className="p-2 rounded-md text-slate-400 hover:text-slate-100" aria-label="Giriş yap" title="Giriş yap"><UserRound className="h-4 w-4" /></button>
            )}
            <button data-testid="coupon-close-button" onClick={() => setOpen(false)} className="p-2 rounded-md text-slate-400 hover:text-slate-100" aria-label="Kapat"><X className="h-4 w-4" /></button>
          </header>

          {authFor ? (
            <div className="flex-1 overflow-y-auto p-4">
              <AuthForm onCancel={() => setAuthFor(null)} onDone={() => { if (authFor === "saved") setTab("saved"); else if (authFor === "result") setTab("result"); setAuthFor(null); }} />
            </div>
          ) : playing && user ? (
            <PlayPanel coupons={playing} onClose={() => { setPlaying(null); setTab("saved"); }} />
          ) : viewing && user ? (
            <PlayedResult coupon={viewing} onClose={() => { setViewing(null); setTab("saved"); }} />
          ) : importing ? (
            <ImportTab onClose={() => { setImporting(false); setTab("draft"); }} />
          ) : optimizing ? (
            <OptimizeTab onClose={() => { setOptimizing(false); setTab("draft"); }} onPool={() => { setOptimizing(false); setOpen(false); onTab("sans"); }} />
          ) : (
            <>
              <nav className="grid grid-cols-3 text-xs font-semibold border-b border-slate-800">
                <button data-testid="coupon-tab-draft" onClick={() => setTab("draft")} className={`py-2.5 border-b-2 ${tab === "draft" ? "border-amber-500 text-amber-300" : "border-transparent text-slate-400 hover:text-slate-200"}`}>
                  Açık Kupon ({n})
                </button>
                <button data-testid="coupon-tab-result" onClick={() => setTab("result")} className={`py-2.5 border-b-2 ${tab === "result" ? "border-amber-500 text-amber-300" : "border-transparent text-slate-400 hover:text-slate-200"}`}>
                  Sonuç
                </button>
                <button data-testid="coupon-tab-saved" onClick={showSaved} className={`py-2.5 border-b-2 ${tab === "saved" ? "border-amber-500 text-amber-300" : "border-transparent text-slate-400 hover:text-slate-200"}`}>
                  Taslaklarım{user ? ` (${drafts.length})` : ""}
                </button>
              </nav>
              {tab !== "saved" && <GameBar />}
              {tab === "saved" && user ? <SavedTab onOpened={() => setTab("draft")} onPlay={setPlaying} onResult={setViewing} /> : tab === "result" ? <ResultTab onNeedAuth={() => setAuthFor("result")} /> : <DraftTab onNeedAuth={() => setAuthFor("save")} onImport={() => setImporting(true)} onOptimize={() => setOptimizing(true)} />}
            </>
          )}
        </section>
      )}

      <button data-testid="coupon-dock-toggle" onClick={() => setOpen(!open)} aria-label={open ? "Kuponu kapat" : "Kuponu aç"}
        className={`fixed z-50 right-4 bottom-4 sm:right-6 sm:bottom-6 h-14 w-14 rounded-full bg-amber-500 text-ink shadow-lg shadow-amber-500/25 flex items-center justify-center transition-transform hover:scale-105 active:scale-95 ${open ? "max-sm:hidden" : ""}`}>
        {open ? <X className="h-6 w-6" /> : <Ticket className="h-6 w-6" />}
        {!open && totalCols > 0 && (
          <span data-testid="coupon-badge" className="absolute -top-1 -right-1 min-w-[1.4rem] h-[1.4rem] px-1 rounded-full bg-rose-500 text-white text-[11px] font-bold flex items-center justify-center ring-2 ring-page">{totalCols}</span>
        )}
      </button>
    </>
  );
};

export default CouponDock;
