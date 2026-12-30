import { useEffect, useRef, useState } from "react";
import { AlertTriangle, ArrowLeft, Camera, CheckCircle2, FileUp, Loader2, Plus, RotateCw, X } from "lucide-react";
import { toast } from "sonner";
import { couponApi, errorText } from "@/lib/api";
import { GAMES, GAME_IDS, gameOf } from "@/lib/games";
import { MAX_COLUMNS, toColumn, useCoupon } from "@/context/CouponContext";
import { confirmAction } from "@/components/ConfirmBar";

const MAX_SIDE = 2000;
const MAX_MB = 10;

// Telefon fotoğrafları büyüktür: göndermeden küçültülür. Küçük görsele dokunulmaz, içindeki kupon bilgisi korunsun.
const shrink = async (file) => {
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) return file;
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight);
    if (k >= 1) return file;
    const c = Object.assign(document.createElement("canvas"), { width: Math.round(img.naturalWidth * k), height: Math.round(img.naturalHeight * k) });
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return await new Promise((ok) => { c.toBlob((b) => ok(b || file), "image/jpeg", 0.9); });
  } catch {
    return file; // tarayıcı açamadıysa kararı sunucu verir
  } finally {
    URL.revokeObjectURL(url);
  }
};

let rowSeq = 0;
const text = (n) => (n == null ? "" : String(n));
const toRow = (r) => ({ key: ++rowSeq, nums: r.numbers.map(text), bonus: text(r.bonus), sure: r.ok, read: r.text });
const emptyRow = (game) => ({ key: ++rowSeq, nums: Array(game.pick).fill(""), bonus: "", sure: true });

// Satırdaki hata; yoksa null
const problem = (row, game) => {
  const ns = row.nums.map(Number);
  if (row.nums.some((x) => !x) || (game.bonusMax && !row.bonus)) return "Eksik sayı var";
  if (ns.some((n) => n < 1 || n > game.max)) return `Sayılar 1–${game.max} arasında olmalı`;
  if (new Set(ns).size !== game.pick) return "Aynı sayı iki kez yazılmış";
  if (game.bonusMax && (Number(row.bonus) < 1 || Number(row.bonus) > game.bonusMax)) return `Artı top 1–${game.bonusMax} arasında olmalı`;
  return null;
};

const NumberBox = ({ value, onChange, label, bonus }) => (
  <input inputMode="numeric" aria-label={label} value={value} maxLength={2} onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))} onFocus={(e) => e.target.select()}
    className={`h-8 w-8 min-w-0 shrink rounded-md border text-center font-mono text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-amber-500 ${value ? "bg-slate-950/40" : "bg-amber-500/15"} ${bonus ? "border-rose-500/60 text-rose-300" : "border-slate-600 text-slate-100"}`} />
);

const Review = ({ scan, preview, onRetry, onRotate, onClose }) => {
  const { importCoupon, coupons } = useCoupon();
  const [gameId, setGameId] = useState(scan.game);
  const [name, setName] = useState(scan.name || "");
  const [byGame, setByGame] = useState(() => Object.fromEntries(GAME_IDS.map((g) => [g, (scan.rows[g] || []).map(toRow)])));
  const game = gameOf(gameId);
  const rows = byGame[gameId];
  const setRows = (upd) => setByGame((all) => ({ ...all, [gameId]: upd(all[gameId]) }));
  const edit = (key, fn) => setRows((l) => l.map((r) => (r.key === key ? { ...fn(r), sure: true } : r)));
  const bad = rows.filter((r) => problem(r, game)).length;
  const check = rows.filter((r) => !r.sure && !problem(r, game)).length;
  const own = scan.source !== "ocr" || !!scan.name;
  const over = rows.length - MAX_COLUMNS;

  const apply = async () => {
    const open = coupons[gameId];
    if (open.columns.length && !(await confirmAction({ title: `Açık ${game.label} kuponunun yerine geçsin mi?`, message: `Açık kupondaki ${open.columns.length} kolon kutudan çıkar. Taslaklarım'a kaydettiğiniz kuponlar silinmez.`, confirmText: "Yeni Kupon Aç", tone: "warning" }))) return;
    importCoupon(gameId, name, rows.map((r) => toColumn(r.nums, game.bonusMax ? r.bonus : null)));
    onClose();
  };

  if (!rows.length && !GAME_IDS.some((g) => byGame[g].length)) {
    return (
      <div className="flex-1 overflow-y-auto p-4 space-y-3" data-testid="import-nothing">
        {preview && <img src={preview} alt="Taranan kupon" className="w-full max-h-48 object-contain rounded-lg border border-slate-800" />}
        <p className="coupon-bubble coupon-bubble-in text-sm text-slate-300">Kolon okunamadı. Kuponu düz bir yere koyup, gölge düşürmeden ve yakından çekin. Yazı yan duruyorsa döndürüp yeniden tarayın.</p>
        {preview && <button type="button" onClick={onRotate} className="btn btn-ghost w-full justify-center"><RotateCw className="h-4 w-4" /> Döndür ve yeniden tara</button>}
        <button type="button" onClick={onRetry} className="btn btn-primary w-full justify-center">Başka dosya seç</button>
        <button type="button" onClick={() => setRows(() => [emptyRow(game)])} className="w-full text-sm font-semibold text-amber-400">Kolonları elle yaz</button>
      </div>
    );
  }
  return (
    <>
      <div className="flex-1 overflow-y-auto p-4 space-y-3" data-testid="import-review">
        {preview && (
          <details className="rounded-lg border border-slate-800" open={!own}>
            <summary className="cursor-pointer px-3 py-2 text-xs font-semibold text-slate-400">Taranan görsel</summary>
            <a href={preview} target="_blank" rel="noreferrer" title="Büyük aç"><img src={preview} alt="Taranan kupon" className="w-full max-h-44 object-contain" /></a>
            {scan.source === "ocr" && <button type="button" onClick={onRotate} className="w-full py-2 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-amber-400"><RotateCw className="h-3.5 w-3.5" /> Döndür ve yeniden tara</button>}
          </details>
        )}
        {bad || check ? (
          <p data-testid="import-status" className="flex items-start gap-2 text-sm text-amber-300"><AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" /> <span>{[bad && `${bad} kolonda eksik ya da hatalı sayı var, tamamlayın ya da çıkarın.`, check && `${check} kolonu kuponla karşılaştırın.`].filter(Boolean).join(" ")}</span></p>
        ) : (
          <p data-testid="import-status" className="flex items-start gap-2 text-sm text-emerald-300"><CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0" /> <span>{rows.length} kolon hazır.{scan.source === "ocr" ? " Aktarmadan önce kuponla karşılaştırın." : ""}</span></p>
        )}
        <label className="block">
          <span className="block text-xs font-semibold text-slate-400 mb-1">Kupon adı{own ? "" : " (isteğe bağlı)"}</span>
          <input data-testid="import-name" className="field w-full text-sm" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="Örneğin: Yılbaşı kuponu" />
        </label>
        {(!scan.game_certain || !scan.rows[gameId]) && (
          <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-900/70 border border-slate-800 text-xs font-semibold" role="group" aria-label="Oyun">
            {GAME_IDS.map((g) => <button key={g} type="button" data-testid={`import-game-${g}`} aria-pressed={g === gameId} onClick={() => setGameId(g)} className={`py-1.5 rounded-md ${g === gameId ? "bg-amber-500 text-ink" : "text-slate-400"}`}>{GAMES[g].label} ({byGame[g].length})</button>)}
          </div>
        )}
        {scan.game_certain && scan.rows[gameId] && <p className="text-xs text-slate-400">Oyun: <b className="text-slate-200" data-testid="import-game">{game.label}</b></p>}
        <ul className="space-y-1.5">
          {rows.map((r, i) => {
            const p = problem(r, game);
            return (
              <li key={r.key} data-testid="import-row" className={`rounded-lg border px-2 py-1.5 ${p ? "border-rose-500/60 bg-rose-500/5" : r.sure ? "border-slate-800" : "border-amber-500/60 bg-amber-500/5"}`}>
                <div className="flex items-center gap-1">
                  <span className="w-5 shrink-0 text-right font-mono text-[11px] text-slate-500">{i + 1}</span>
                  {r.nums.map((v, k) => <NumberBox key={k} value={v} label={`${i + 1}. kolon, ${k + 1}. sayı`} onChange={(x) => edit(r.key, (o) => ({ ...o, nums: o.nums.map((y, j) => (j === k ? x : y)) }))} />)}
                  {game.bonusMax && <><span className="text-slate-500">+</span><NumberBox bonus value={r.bonus} label={`${i + 1}. kolon, artı top`} onChange={(x) => edit(r.key, (o) => ({ ...o, bonus: x }))} /></>}
                  <button type="button" onClick={() => setRows((l) => l.filter((x) => x.key !== r.key))} className="ml-auto p-1 text-slate-500 hover:text-rose-400" aria-label={`${i + 1}. kolonu çıkar`}><X className="h-3.5 w-3.5" /></button>
                </div>
                {(p || !r.sure) && (
                  <p className={`mt-1 pl-6 text-[11px] ${p ? "text-rose-300" : "text-amber-300"}`}>{p ? <>{p}{r.read && <span className="text-slate-400"> · Okunan: {r.read}</span>}</> : <>Kontrol edin. <button type="button" onClick={() => edit(r.key, (o) => o)} className="font-semibold underline underline-offset-2">Doğru</button></>}</p>
                )}
              </li>
            );
          })}
        </ul>
        <button type="button" data-testid="import-add-row" onClick={() => setRows((l) => [...l, emptyRow(game)])} className="inline-flex items-center gap-1 text-xs font-semibold text-amber-400"><Plus className="h-3.5 w-3.5" /> Kolon ekle</button>
      </div>
      <div className="border-t border-slate-800 p-3 bg-slate-950/60 space-y-2">
        {over > 0 && <p className="text-xs text-rose-300">Bir kupona en fazla {MAX_COLUMNS} kolon eklenebilir; {over} kolon çıkarın.</p>}
        <div className="flex gap-2">
          <button type="button" onClick={onRetry} className="btn btn-ghost">Baştan</button>
          <button type="button" data-testid="import-apply" disabled={!rows.length || bad > 0 || over > 0} onClick={apply} className="btn btn-primary flex-1 justify-center">Kuponu oluştur ({rows.length})</button>
        </div>
      </div>
    </>
  );
};

// Dışarıdan kupon: dosya ya da fotoğraf → tarama → kontrol → yeni açık kupon. Giriş gerekmez.
const ImportTab = ({ onClose }) => {
  const { game } = useCoupon();
  const [busy, setBusy] = useState(false);
  const [scan, setScan] = useState(null);
  const [preview, setPreview] = useState(null);
  const source = useRef({ file: null, rotate: 0 });
  const alive = useRef(true);
  const fileInput = useRef(null);
  const cameraInput = useRef(null);
  const [touch] = useState(() => window.matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 0);

  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const run = async (file, rotate) => {
    setBusy(true);
    try {
      const body = new FormData();
      body.append("file", file, file.name || "kupon.jpg");
      const { data } = await couponApi.post("/scan", body, { params: { game, rotate } });
      if (!alive.current) return;
      source.current = { file, rotate };
      setScan({ ...data, key: Date.now() });
    } catch (err) {
      if (alive.current) toast.error(errorText(err, "Kupon taranamadı"));
    } finally {
      if (alive.current) setBusy(false);
    }
  };
  const pick = async (e) => {
    const chosen = e.target.files[0];
    e.target.value = "";
    if (!chosen) return;
    setBusy(true);
    const file = await shrink(chosen);
    if (!alive.current) return;
    if (file.size > MAX_MB * 1024 * 1024) { setBusy(false); toast.error(`Dosya en fazla ${MAX_MB} MB olabilir`); return; }
    setPreview(/^image\//.test(file.type) ? URL.createObjectURL(file) : null);
    run(file, 0);
  };
  const reset = () => { setScan(null); setPreview(null); };

  return (
    <div className="flex-1 min-h-0 flex flex-col" data-testid="coupon-import">
      <div className="flex items-center gap-2 px-3 py-2 border-b border-slate-800">
        <button type="button" data-testid="import-back" onClick={onClose} className="p-1.5 text-slate-400 hover:text-slate-100" aria-label="Kupona dön"><ArrowLeft className="h-4 w-4" /></button>
        <p className="text-sm font-semibold text-slate-100">Dışarıdan kupon aktar</p>
      </div>
      {busy ? (
        <div className="flex-1 p-8 flex flex-col items-center justify-center gap-3 text-center" role="status" data-testid="import-busy">
          <Loader2 className="h-8 w-8 animate-spin text-amber-400" />
          <p className="text-sm text-slate-300">Kupon taranıyor</p>
          <p className="text-xs text-slate-500">Kolon sayısına göre yarım dakikayı bulabilir.</p>
        </div>
      ) : scan ? (
        <Review key={scan.key} scan={scan} preview={preview} onRetry={reset} onClose={onClose} onRotate={() => run(source.current.file, (source.current.rotate + 90) % 360)} />
      ) : (
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          <p className="coupon-bubble coupon-bubble-in text-sm text-slate-300 leading-relaxed">Kolon Havuzu kuponu, bayi kuponu ya da kâğıda yazdığınız kolonlar okunur. Aktarmadan önce sayıları kontrol edip düzeltebilirsiniz.</p>
          {touch && <button type="button" data-testid="import-camera" onClick={() => cameraInput.current.click()} className="btn btn-primary btn-lg w-full justify-center"><Camera className="h-5 w-5" /> Fotoğraf çek</button>}
          <button type="button" data-testid="import-file" onClick={() => fileInput.current.click()} className={`btn ${touch ? "btn-ghost" : "btn-primary"} btn-lg w-full justify-center`}><FileUp className="h-5 w-5" /> PDF, PNG ya da JPG seç</button>
          <p className="text-[11px] text-slate-500">Dosya yalnızca taranır, saklanmaz. Kalemle işaretlenen oyun kartları okunmaz.</p>
        </div>
      )}
      <input ref={fileInput} type="file" accept="application/pdf,image/png,image/jpeg,image/webp" onChange={pick} className="hidden" data-testid="import-file-input" />
      <input ref={cameraInput} type="file" accept="image/*" capture="environment" onChange={pick} className="hidden" data-testid="import-camera-input" />
    </div>
  );
};

export default ImportTab;
