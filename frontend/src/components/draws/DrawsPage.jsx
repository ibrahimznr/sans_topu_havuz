import { useEffect, useState, useCallback } from "react";
import { toast } from "sonner";
import { drawApi } from "@/lib/api";
import { Label } from "@/components/Panel";
import DrawEntry from "@/components/draws/DrawEntry";
import StatsDashboard from "@/components/draws/StatsDashboard";
import DrawList from "@/components/draws/DrawList";

const DrawsPage = () => {
  const [draws, setDraws] = useState([]);
  const [stats, setStats] = useState(null);

  const load = useCallback(async () => {
    try {
      const [d, s] = await Promise.all([drawApi.get(""), drawApi.get("/stats/summary")]);
      setDraws(d.data);
      setStats(s.data);
    } catch {
      toast.error("Çekilişler yüklenemedi");
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const remove = async (id) => {
    if (!window.confirm("Bu çekilişi silmek istediğinize emin misiniz?")) return;
    try {
      await drawApi.delete(`/${id}`);
      toast.success("Çekiliş silindi");
      load();
    } catch {
      toast.error("Çekiliş silinemedi");
    }
  };

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-20 space-y-6" data-testid="draws-page">
      <section className="rise pt-10 sm:pt-14 pb-2">
        <Label>Gerçek Çekiliş Sonuçları</Label>
        <h1 className="font-display text-4xl sm:text-5xl font-black tracking-tight text-slate-50 mt-3 leading-[1.02]">
          Çekilişler & <span className="text-amber-400">İstatistik</span>
        </h1>
        <p className="text-slate-400 mt-4 max-w-2xl leading-relaxed">
          Çekilen kombinasyonları girin; üretilen havuzdaki ID karşılığını, kısmi eşleşmeleri ve en çok / en az çıkan sayıları görün.
        </p>
      </section>
      <DrawEntry onAdded={load} />
      {stats && <StatsDashboard stats={stats} />}
      <DrawList draws={draws} onDelete={remove} />
    </main>
  );
};

export default DrawsPage;
