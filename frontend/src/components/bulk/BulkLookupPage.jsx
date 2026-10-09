import { useEffect, useState } from "react";
import { toast } from "sonner";
import api from "@/lib/api";
import IdQueryInput from "@/components/bulk/IdQueryInput";
import BulkResults from "@/components/bulk/BulkResults";
import { mergeIds } from "@/components/bulk/ids";

const STORE = "bulk-lookup-ids";

const BulkLookupPage = ({ total }) => {
  const [ids, setIds] = useState(() => JSON.parse(localStorage.getItem(STORE) || "[]"));
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    localStorage.setItem(STORE, JSON.stringify(ids));
    if (!ids.length || !total) {
      setResult(null);
      return;
    }
    let live = true;
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const { data } = await api.post("/bulk-lookup", { ids });
        if (live) setResult(data);
      } catch (e) {
        if (live) toast.error(e.response?.data?.detail || "Sorgu hatası");
      } finally {
        if (live) setLoading(false);
      }
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [ids, total]);

  const add = (incoming) => {
    const next = mergeIds(ids, incoming);
    const added = next.length - ids.length;
    if (!added) toast.info("Bu ID'ler zaten listede");
    else if (incoming.length > 1) toast.success(`${added} ID eklendi`);
    setIds(next);
  };

  return (
    <main data-testid="bulk-lookup-page" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-20 space-y-6">
      <section className="pt-10 pb-2 rise">
        <p className="text-xs font-semibold uppercase tracking-[0.25em] text-amber-400/90 mb-3">Ard arda ID sorgusu</p>
        <h1 className="font-display font-black tracking-tight text-4xl sm:text-5xl text-slate-50 leading-[1.05]">
          Toplu <span className="text-amber-400">ID Sorgu</span>
        </h1>
        <p className="mt-4 max-w-2xl text-slate-400 leading-relaxed">
          ID'leri tek tek ya da toplu girin; sistem havuzdaki eşleşen kolonları sırayla listeler, Excel veya metin olarak çıktı verir.
        </p>
      </section>
      <IdQueryInput onAdd={add} disabled={!total} />
      <BulkResults ids={ids} result={result} loading={loading} onRemove={(id) => setIds(ids.filter((i) => i !== id))} onClear={() => setIds([])} />
    </main>
  );
};

export default BulkLookupPage;
