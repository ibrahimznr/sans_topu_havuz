import { useEffect, useState } from "react";
import "@/App.css";
import { Layers, Loader2 } from "lucide-react";
import { siteApi } from "@/lib/site";
import { useTheme } from "@/lib/theme";
import ThemeToggle from "@/components/ThemeToggle";
import RichText from "@/components/site/RichText";

// ?metin=aydinlatma|sozlesme|gizlilik: yayındaki yasal metin
const LegalPage = ({ kind }) => {
  const [doc, setDoc] = useState(undefined);
  const { theme, toggle } = useTheme();
  useEffect(() => {
    siteApi.get(`/legal/${encodeURIComponent(kind)}`).then(({ data }) => { setDoc(data); document.title = `${data.title} · Kolon Havuzu`; }).catch(() => setDoc(null));
  }, [kind]);
  return (
    <div className="app-bg min-h-screen text-slate-200">
      <header className="sticky top-0 z-30 glass border-b border-slate-800/80">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <a href="/" className="flex items-center gap-3 min-w-0"><span className="p-2 rounded-lg bg-amber-500 text-ink shrink-0"><Layers className="h-5 w-5" /></span><span className="font-display font-black tracking-tight text-slate-50 truncate">Kolon Havuzu</span></a>
          <ThemeToggle theme={theme} onToggle={toggle} />
        </div>
      </header>
      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-8" data-testid="legal-page">
        {doc === undefined ? <Loader2 className="h-8 w-8 mx-auto animate-spin text-amber-400" /> : !doc ? <p className="panel p-8 text-center text-slate-300">Bu metin henüz yayınlanmadı.</p> : (
          <article className="panel p-5 sm:p-8">
            <h1 className="font-display text-2xl sm:text-3xl font-black text-slate-50">{doc.title}</h1>
            <p className="mt-1 mb-6 text-xs text-slate-400">Sürüm {doc.version} · {new Date(doc.published_at).toLocaleDateString("tr-TR")}</p>
            <RichText text={doc.body} />
          </article>
        )}
      </main>
    </div>
  );
};

export default LegalPage;
