import { useState } from "react";
import { ChevronDown, Trash2, Loader2, CheckCircle2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { drawApi, fmt } from "@/lib/api";
import { ComboBalls } from "@/components/Ball";
import MatchDetail from "@/components/draws/MatchDetail";

const ExactBadge = ({ m, id }) => {
  if (!m.pool_size) return <span className="text-xs text-slate-500">Havuz boş — önce kombinasyon üretin</span>;
  if (!m.exact_id) return <span data-testid={`draw-exact-${id}`} className="inline-flex items-center gap-1 text-xs text-rose-300"><XCircle className="h-3.5 w-3.5" /> Havuzda yok</span>;
  return (
    <span data-testid={`draw-exact-${id}`} className="inline-flex flex-wrap items-center gap-2 text-xs">
      <span className="font-mono text-sm text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-full px-3 py-1">ID #{fmt(m.exact_id)}</span>
      <span className={`inline-flex items-center gap-1 ${m.bonus_match ? "text-emerald-300" : "text-slate-400"}`}>
        {m.bonus_match ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}
        Artı top {m.bonus_match ? "tuttu" : `tutmadı (havuz: +${m.exact_combination.bonus_number})`}
      </span>
    </span>
  );
};

const DrawRow = ({ draw, onDelete }) => {
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(false);
  const m = draw.match;

  const toggle = async () => {
    if (!open && !detail) {
      setLoading(true);
      try {
        const { data } = await drawApi.get(`/${draw.id}/matches`);
        setDetail(data);
      } catch {
        toast.error("Eşleşmeler yüklenemedi");
      } finally {
        setLoading(false);
      }
    }
    setOpen((o) => !o);
  };

  return (
    <li data-testid={`draw-row-${draw.id}`} className="rounded-xl border border-slate-800 bg-slate-950/40">
      <div className="flex flex-col md:flex-row md:items-center gap-3 p-4">
        <span className="font-mono text-xs text-slate-400 w-24 shrink-0">{draw.draw_date ? new Date(draw.draw_date).toLocaleDateString("tr-TR") : "Tarihsiz"}</span>
        <ComboBalls main={draw.main_numbers} bonus={draw.bonus_number} />
        <div className="md:ml-4 flex-1"><ExactBadge m={m} id={draw.id} /></div>
        <div className="flex items-center gap-1">
          {m.tiers.slice(1, 3).map((t) => (
            <span key={t.hits} className="text-[11px] font-mono text-slate-400 bg-slate-800/60 rounded-md px-2 py-1">{t.hits}/5: {fmt(t.count)}</span>
          ))}
          <button data-testid={`draw-expand-${draw.id}`} onClick={toggle} className="p-2 rounded-md text-slate-400 hover:text-amber-300 hover:bg-slate-800 transition-colors" aria-label="Detay">
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ChevronDown className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} />}
          </button>
          <button data-testid={`draw-delete-${draw.id}`} onClick={() => onDelete(draw.id)} className="p-2 rounded-md text-slate-500 hover:text-rose-300 hover:bg-slate-800 transition-colors" aria-label="Sil">
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>
      {open && detail && <MatchDetail detail={detail} drawId={draw.id} />}
    </li>
  );
};

export default DrawRow;
