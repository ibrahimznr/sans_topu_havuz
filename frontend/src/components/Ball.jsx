export const Ball = ({ n, bonus = false, size = "md", testId }) => {
  const s = size === "xs" ? "w-6 h-6 text-[10px]" : size === "sm" ? "w-8 h-8 text-xs" : size === "lg" ? "w-12 h-12 text-base sm:w-14 sm:h-14 sm:text-lg" : "w-10 h-10 text-sm";
  return (
    <span
      data-testid={testId}
      className={`ball ${bonus ? "ball-bonus" : "ball-main"} ${s} rounded-full inline-flex items-center justify-center font-mono font-bold tabular-nums shrink-0`}
    >
      {n}
    </span>
  );
};

export const ComboBalls = ({ main, bonus, size = "sm", testIdPrefix }) => (
  <div className={`flex items-center flex-wrap ${size === "xs" ? "gap-1" : "gap-1.5 sm:gap-2"}`}>
    {main.map((n, i) => (
      <Ball key={i} n={n} size={size} testId={testIdPrefix ? `${testIdPrefix}-main-${i}` : undefined} />
    ))}
    {bonus != null && (
      <>
        <span className={`text-slate-500 font-mono ${size === "xs" ? "text-xs" : "px-0.5"}`}>+</span>
        <Ball n={bonus} bonus size={size} testId={testIdPrefix ? `${testIdPrefix}-bonus` : undefined} />
      </>
    )}
  </div>
);
