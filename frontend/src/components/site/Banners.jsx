import { useEffect, useState } from "react";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import { THEMES, followLink, mediaUrl, track } from "@/lib/site";

export const BannerCard = ({ banner: b, onOpen }) => (
  <div data-testid="site-banner" className="relative overflow-hidden rounded-2xl text-white min-h-[11rem] sm:min-h-[13rem] flex items-end"
    style={{ background: (THEMES[b.theme] || THEMES.amber).bg }}>
    {b.image_id && <img src={mediaUrl(b.image_id)} alt="" className="absolute inset-0 h-full w-full object-cover" />}
    {b.image_id && <span className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/40 to-black/10" />}
    <div className="relative p-5 pb-9 sm:p-8 sm:pb-10 max-w-2xl min-w-0">
      <p className="font-display text-2xl sm:text-3xl font-black leading-tight break-words">{b.title}</p>
      {b.text && <p className="mt-2 text-sm sm:text-base text-white/90 break-words">{b.text}</p>}
      {b.link && (
        <button type="button" onClick={onOpen} data-testid="site-banner-link" className="mt-4 inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-sm font-semibold text-[#0b0f19] hover:opacity-90">
          {b.link_label || "İncele"} <ArrowRight className="h-4 w-4" />
        </button>
      )}
    </div>
  </div>
);

const Banners = ({ banners, onTab }) => {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const n = banners.length;
  useEffect(() => {
    if (n < 2 || paused || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;
    const t = setInterval(() => setI((x) => (x + 1) % n), 7000);
    return () => clearInterval(t);
  }, [n, paused]);
  if (!n) return null;
  const b = banners[i % n];
  const arrow = "absolute top-3 p-1.5 rounded-full bg-black/40 text-white hover:bg-black/60";
  return (
    <section aria-label="Duyurular" className="relative" data-testid="site-banners" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
      <BannerCard key={b.id} banner={b} onOpen={() => { track("banner_click", { ref: b.id }); followLink(b.link, onTab); }} />
      {n > 1 && (
        <>
          <button type="button" className={`${arrow} right-12`} onClick={() => setI((i - 1 + n) % n)} aria-label="Önceki duyuru"><ChevronLeft className="h-4 w-4" /></button>
          <button type="button" className={`${arrow} right-3`} onClick={() => setI((i + 1) % n)} aria-label="Sonraki duyuru" data-testid="site-banner-next"><ChevronRight className="h-4 w-4" /></button>
          <div className="absolute bottom-3 left-5 sm:left-8 flex gap-1.5" aria-hidden="true">
            {banners.map((x, k) => <span key={x.id} className={`h-1.5 rounded-full ${k === i % n ? "w-5 bg-white" : "w-1.5 bg-white/50"}`} />)}
          </div>
        </>
      )}
    </section>
  );
};

export default Banners;
