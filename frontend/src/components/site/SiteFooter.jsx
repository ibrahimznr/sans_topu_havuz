import { useSite } from "@/context/SiteContext";
import { legalUrl } from "@/lib/site";

// Yayınlanmış metin ya da iletişim adresi yoksa hiç görünmez
const SiteFooter = () => {
  const { legal, settings } = useSite();
  if (!legal.length && !settings.contact_email) return null;
  return (
    <footer data-testid="site-footer" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-24 pr-24 flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-400">
      {legal.map((l) => <a key={l.kind} href={legalUrl(l.kind)} target="_blank" rel="noreferrer" className="hover:text-amber-300 underline underline-offset-2">{l.title}</a>)}
      {settings.contact_email && <a href={`mailto:${settings.contact_email}`} className="hover:text-amber-300">İletişim: {settings.contact_email}</a>}
    </footer>
  );
};

export default SiteFooter;
