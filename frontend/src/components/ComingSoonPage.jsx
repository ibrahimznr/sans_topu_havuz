import { Hourglass } from "lucide-react";
import { GROUPS } from "@/components/Sidebar";

// Henüz hazırlanmayan şans oyunları için yer tutucu sayfa
const ComingSoonPage = ({ tab }) => (
  <main data-testid={`coming-soon-${tab.id}`} className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-20">
    <section className="rise pt-10 sm:pt-14 pb-2">
      <p className="text-[11px] font-semibold uppercase tracking-[0.25em] text-amber-400/90">{GROUPS[tab.group]?.label || "Yakında"}</p>
      <h1 className="font-display text-4xl sm:text-5xl font-black tracking-tight text-slate-50 mt-3 leading-[1.05]">{tab.label}</h1>
    </section>
    <section className="panel rise mt-6 p-8 sm:p-12 flex flex-col items-center text-center" style={{ animationDelay: "80ms" }}>
      <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-400">
        <tab.icon className="h-8 w-8" />
      </div>
      <p className="mt-5 inline-flex items-center gap-2 font-display text-2xl font-bold text-slate-100">
        <Hourglass className="h-5 w-5 text-amber-400" /> Hazırlanıyor
      </p>
      <p className="mt-2 text-sm text-slate-400 max-w-md">{tab.label} bölümü üzerinde çalışılıyor. Yakında burada olacak.</p>
    </section>
  </main>
);

export default ComingSoonPage;
