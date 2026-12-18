// cols: ana sayı ızgarasının sütun sınıfları (varsayılan Şans Topu 1–34 düzeni)
const NumberGrid = ({ max, isSelected, isDisabled, onToggle, bonus = false, testId, cols }) => (
  <div data-testid={testId} className={`grid gap-2 ${bonus ? "grid-cols-7" : cols || "grid-cols-7 sm:grid-cols-10 lg:grid-cols-[repeat(17,minmax(0,1fr))]"}`}>
    {Array.from({ length: max }, (_, i) => i + 1).map((n) => {
      const sel = isSelected(n);
      return (
        <button
          key={n}
          data-testid={`${bonus ? "bonus" : "main"}-number-${n}`}
          onClick={() => onToggle(n)}
          disabled={!sel && isDisabled(n)}
          className={`pick ${bonus ? "pick-bonus" : "pick-main"} ${sel ? "is-on" : ""} aspect-square w-full max-w-[44px] mx-auto rounded-full font-mono font-bold text-xs sm:text-sm tabular-nums`}
        >
          {n}
        </button>
      );
    })}
  </div>
);

export default NumberGrid;
