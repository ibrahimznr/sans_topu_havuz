import { useEffect, useRef, useSyncExternalStore } from "react";
import { AlertTriangle, Trash2, HelpCircle, X } from "lucide-react";

// Tarayıcının confirm() penceresi yerine ekranın üst-ortasında yatay onay çubuğu.
// Her yerden çağrılır: if (!(await confirmAction({ title, message, confirmText }))) return;
// Aynı anda tek onay açıktır; yenisi gelirse önceki "vazgeç" sayılır.

let current = null; // { opts, resolve, id }
const listeners = new Set();
const emit = () => listeners.forEach((l) => l());
let seq = 0;

export const confirmAction = (opts) => new Promise((resolve) => {
  if (current) current.resolve(false);
  current = { opts: { tone: "danger", confirmText: "Evet", cancelText: "Vazgeç", ...opts }, resolve, id: ++seq };
  emit();
});

const settle = (value) => {
  if (!current) return;
  current.resolve(value);
  current = null;
  emit();
};

const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };
const snapshot = () => current;

const TONES = {
  danger: { icon: Trash2, ring: "bg-rose-500/15 text-rose-400", button: "bg-rose-600 hover:bg-rose-500 text-white", bar: "from-rose-500 to-amber-500" },
  warning: { icon: AlertTriangle, ring: "bg-amber-500/15 text-amber-400", button: "bg-amber-500 hover:bg-amber-400 text-ink", bar: "from-amber-500 to-amber-300" },
  info: { icon: HelpCircle, ring: "bg-blue-500/15 text-blue-400", button: "bg-amber-500 hover:bg-amber-400 text-ink", bar: "from-blue-500 to-amber-500" },
};

const ConfirmBar = () => {
  const active = useSyncExternalStore(subscribe, snapshot);
  const okRef = useRef(null);

  useEffect(() => {
    if (!active) return undefined;
    okRef.current?.focus();
    const onKey = (e) => {
      if (e.key === "Escape") { e.preventDefault(); settle(false); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active]);

  if (!active) return null;
  const { title, message, confirmText, cancelText, tone } = active.opts;
  const t = TONES[tone] || TONES.danger;
  const Icon = t.icon;

  return (
    <>
      {/* Hafif perde: onay açıkken arkadaki düğmelere basılmasın; tıklamak vazgeçmektir */}
      <div data-testid="confirm-backdrop" onClick={() => settle(false)} className="fixed inset-0 z-[90] bg-slate-950/25 backdrop-blur-[1px] confirm-fade" />
      <div className="fixed z-[100] inset-x-0 top-3 sm:top-4 flex justify-center px-3 pointer-events-none">
        <section key={active.id} role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-message" data-testid="confirm-bar"
          className="confirm-drop pointer-events-auto relative w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-700/80 bg-dock shadow-2xl shadow-black/40">
          <span className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${t.bar}`} />
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 px-4 py-3.5 sm:pl-5 sm:pr-4">
            <div className="flex items-start sm:items-center gap-3 flex-1 min-w-0">
              <span className={`h-10 w-10 rounded-full flex items-center justify-center shrink-0 ${t.ring}`}><Icon className="h-5 w-5" /></span>
              <div className="min-w-0 flex-1">
                <p id="confirm-title" data-testid="confirm-title" className="font-display font-bold text-slate-50 leading-tight">{title}</p>
                {message && <p id="confirm-message" data-testid="confirm-message" className="text-sm text-slate-400 mt-0.5 leading-snug">{message}</p>}
              </div>
              <button onClick={() => settle(false)} className="sm:hidden p-1.5 -mr-1 rounded-md text-slate-500 hover:text-slate-200" aria-label="Kapat"><X className="h-4 w-4" /></button>
            </div>
            <div className="flex gap-2 shrink-0">
              <button data-testid="confirm-cancel" onClick={() => settle(false)} className="btn btn-ghost flex-1 sm:flex-none justify-center">{cancelText}</button>
              <button ref={okRef} data-testid="confirm-ok" onClick={() => settle(true)}
                className={`btn flex-1 sm:flex-none justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:ring-offset-2 focus-visible:ring-offset-page ${t.button}`}>
                {confirmText}
              </button>
            </div>
          </div>
        </section>
      </div>
    </>
  );
};

export default ConfirmBar;
