import { Moon, Sun } from "lucide-react";

// Koyu / açık tema anahtarı: iki seçenekli, seçili olan vurgulu
const ThemeToggle = ({ theme, onToggle }) => {
  const dark = theme === "dark";
  return (
    <button type="button" data-testid="theme-toggle" onClick={onToggle} role="switch" aria-checked={!dark}
      aria-label={dark ? "Açık temaya geç" : "Koyu temaya geç"} title={dark ? "Açık tema" : "Koyu tema"}
      className="relative inline-flex items-center h-9 w-[4.25rem] shrink-0 rounded-full border border-slate-700 bg-slate-800/60 p-1 transition-colors hover:border-amber-500/60">
      <span className={`absolute top-1 h-7 w-7 rounded-full bg-amber-500 shadow transition-transform duration-200 ${dark ? "translate-x-0" : "translate-x-[1.9rem]"}`} />
      <span className={`relative z-10 flex h-7 w-7 items-center justify-center transition-colors ${dark ? "text-ink" : "text-slate-400"}`}><Moon className="h-3.5 w-3.5" /></span>
      <span className={`relative z-10 flex h-7 w-7 items-center justify-center transition-colors ${dark ? "text-slate-400" : "text-ink"}`}><Sun className="h-3.5 w-3.5" /></span>
    </button>
  );
};

export default ThemeToggle;
