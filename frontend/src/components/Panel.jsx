export const Panel = ({ title, desc, icon: Icon, action, children, className = "", testId, delay = 0 }) => (
  <section
    data-testid={testId}
    className={`panel rise p-5 sm:p-7 ${className}`}
    style={{ animationDelay: `${delay}ms` }}
  >
    {(title || action) && (
      <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
        <div className="flex items-start gap-3">
          {Icon && (
            <div className="mt-0.5 p-2 rounded-lg bg-slate-800/80 border border-slate-700/60">
              <Icon className="h-4 w-4 text-amber-400" />
            </div>
          )}
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-50">{title}</h2>
            {desc && <p className="text-sm text-slate-400 mt-1">{desc}</p>}
          </div>
        </div>
        {action}
      </div>
    )}
    {children}
  </section>
);

export const Label = ({ children }) => (
  <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400">{children}</span>
);
