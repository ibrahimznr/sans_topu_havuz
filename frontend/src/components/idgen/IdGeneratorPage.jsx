import { useEffect, useState, useCallback } from "react";
import { toast } from "sonner";
import { idApi } from "@/lib/api";
import { Label } from "@/components/Panel";
import { useCoupon } from "@/context/CouponContext";
import { BlockNotice } from "@/components/plays/GuardNotice";
import IdForm from "@/components/idgen/IdForm";
import IdResult from "@/components/idgen/IdResult";
import BatchHistory from "@/components/idgen/BatchHistory";

const IdGeneratorPage = () => {
  const { guard } = useCoupon();
  const [result, setResult] = useState(null);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(false);

  const loadHistory = useCallback(async () => {
    try {
      const { data } = await idApi.get("/batches?limit=10");
      setHistory(data);
    } catch {
      setHistory([]);
    }
  }, []);

  useEffect(() => { loadHistory(); }, [loadHistory]);

  const generate = async (payload) => {
    setLoading(true);
    try {
      const { data } = await idApi.post("/generate", payload);
      setResult(data);
      data.warning ? toast.warning(data.warning) : toast.success(`${data.ids.length.toLocaleString("tr-TR")} benzersiz ID üretildi ve kaydedildi`);
      loadHistory();
    } catch (e) {
      toast.error(e.response?.data?.detail?.[0]?.msg || e.response?.data?.detail || "ID üretilirken hata oluştu");
    } finally {
      setLoading(false);
    }
  };

  const open = async (id) => {
    try {
      const { data } = await idApi.get(`/batches/${id}`);
      setResult(data);
    } catch {
      toast.error("Kayıt yüklenemedi");
    }
  };

  const remove = async (id) => {
    try {
      await idApi.delete(`/batches/${id}`);
      if (result?.id === id) setResult(null);
      toast.success("Kayıt silindi");
      loadHistory();
    } catch {
      toast.error("Kayıt silinemedi");
    }
  };

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-20 space-y-6" data-testid="id-generator-page">
      <section className="rise pt-10 sm:pt-14 pb-2">
        <Label>İstatistiksel Hedef Tabanlı Üretim</Label>
        <h1 className="font-display text-4xl sm:text-5xl font-black tracking-tight text-slate-50 mt-3 leading-[1.02]">
          Otomatik <span className="text-amber-400">ID Üreteci</span>
        </h1>
        <p className="text-slate-400 mt-4 max-w-2xl leading-relaxed">
          [Min, Max] aralığında N adet benzersiz tam sayı üretin. İsterseniz aritmetik, geometrik veya harmonik ortalamayı hedef değere sabitleyin.
        </p>
      </section>
      <BlockNotice kind="ids" />
      <div className="grid lg:grid-cols-[1.5fr_1fr] gap-6 items-start">
        <IdForm onSubmit={generate} loading={loading} blocked={!!guard?.ids_block} />
        <BatchHistory items={history} activeId={result?.id} onOpen={open} onDelete={remove} />
      </div>
      {result && <IdResult result={result} />}
    </main>
  );
};

export default IdGeneratorPage;
