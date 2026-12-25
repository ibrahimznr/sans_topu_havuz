import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, Pause, Play, X } from "lucide-react";
import { THEMES, followLink, mediaUrl, track } from "@/lib/site";

const SEEN_KEY = "stories-seen";
const readSeen = () => { try { return JSON.parse(localStorage.getItem(SEEN_KEY)) || []; } catch { return []; } };
const POSITION = { top: "justify-start pt-20", center: "justify-center", bottom: "justify-end pb-10" };

// Tek hikâye sayfası: izleyicide ve yönetim panelindeki önizlemede aynı bileşen
export const StorySlide = ({ slide: s, onOpen }) => (
  <div className="relative h-full w-full overflow-hidden text-white" style={{ background: (THEMES[s.theme] || THEMES.amber).bg }}>
    {s.image_id && <img src={mediaUrl(s.image_id)} alt="" className="absolute inset-0 h-full w-full object-cover" />}
    {s.image_id && (s.heading || s.text) && <span className="absolute inset-0 bg-black/40" />}
    <div className={`relative h-full flex flex-col px-6 text-center ${POSITION[s.position] || POSITION.bottom}`}>
      {s.heading && <p className="font-display text-2xl font-black leading-tight break-words">{s.heading}</p>}
      {s.text && <p className="mt-2 text-sm leading-relaxed whitespace-pre-line break-words">{s.text}</p>}
      {s.link && <button type="button" data-testid="story-link" onClick={onOpen} className="relative z-20 mt-5 self-center rounded-full bg-white px-5 py-2 text-sm font-semibold text-[#0b0f19]">{s.link_label || "İncele"}</button>}
    </div>
  </div>
);

const Viewer = ({ stories, start, onClose, onSeen, onTab }) => {
  const [pos, setPos] = useState([start, 0]);
  const [paused, setPaused] = useState(false);
  const box = useRef(null);
  const [si, pi] = pos;
  const story = stories[si];
  const slide = story.slides[pi];

  const next = useCallback(() => {
    if (pi + 1 < stories[si].slides.length) setPos([si, pi + 1]);
    else if (si + 1 < stories.length) setPos([si + 1, 0]);
    else onClose();
  }, [si, pi, stories, onClose]);
  const prev = useCallback(() => {
    if (pi > 0) setPos([si, pi - 1]);
    else if (si > 0) setPos([si - 1, stories[si - 1].slides.length - 1]);
  }, [si, pi, stories]);

  useEffect(() => { track("story_open", { ref: story.id }); onSeen(story); }, [story, onSeen]);
  useEffect(() => {
    const before = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    box.current?.focus();
    return () => { document.body.style.overflow = overflow; before?.focus?.(); };
  }, []);
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") next();
      else if (e.key === "ArrowLeft") prev();
      else if (e.key === "Tab") {
        // Odak izleyicinin içinde kalsın
        const items = [...box.current.querySelectorAll("button")];
        const at = items.indexOf(document.activeElement);
        e.preventDefault();
        items[(at + (e.shiftKey ? -1 : 1) + items.length) % items.length]?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [next, prev, onClose]);

  return createPortal(
    <div className="fixed inset-0 z-[80] bg-black/90 flex items-center justify-center" onClick={onClose}>
      <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={story.title} data-testid="story-viewer" onClick={(e) => e.stopPropagation()}
        className="relative h-full w-full sm:h-[min(90vh,800px)] sm:w-auto sm:aspect-[9/16] sm:rounded-2xl overflow-hidden outline-none">
        <StorySlide slide={slide} onOpen={() => { track("story_click", { ref: story.id }); followLink(slide.link, onTab); onClose(); }} />
        <button type="button" onClick={prev} aria-label="Önceki" className="absolute left-0 top-16 bottom-0 z-10 w-1/3 flex items-center justify-start p-2 text-white/60 hover:text-white"><ChevronLeft className="h-6 w-6" /></button>
        <button type="button" onClick={next} aria-label="Sonraki" data-testid="story-next" className="absolute right-0 top-16 bottom-0 z-10 w-1/3 flex items-center justify-end p-2 text-white/60 hover:text-white"><ChevronRight className="h-6 w-6" /></button>
        <div className="absolute inset-x-0 top-0 z-20 p-3 bg-gradient-to-b from-black/60 to-transparent text-white">
          <div className="flex gap-1">
            {story.slides.map((s, k) => (
              <span key={k} className="h-1 flex-1 rounded-full bg-white/35 overflow-hidden">
                {k < pi && <span className="block h-full bg-white" />}
                {k === pi && <span key={`${si}-${pi}`} className="story-progress block h-full bg-white" onAnimationEnd={next}
                  style={{ animationDuration: `${s.seconds}s`, animationPlayState: paused ? "paused" : "running" }} />}
              </span>
            ))}
          </div>
          <div className="mt-2 flex items-center gap-1">
            <p className="flex-1 min-w-0 truncate text-sm font-semibold">{story.title}</p>
            <button type="button" onClick={() => setPaused((p) => !p)} className="p-2" aria-label={paused ? "Devam et" : "Duraklat"}>{paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}</button>
            <button type="button" onClick={onClose} className="p-2" aria-label="Kapat" data-testid="story-close"><X className="h-5 w-5" /></button>
          </div>
        </div>
      </div>
    </div>, document.body);
};

const Stories = ({ stories, onTab }) => {
  const [open, setOpen] = useState(null);
  const [seen, setSeen] = useState(readSeen);
  const close = useCallback(() => setOpen(null), []);
  const markSeen = useCallback((s) => setSeen((list) => {
    if (list.includes(s.id)) return list;
    const next = [...list, s.id].slice(-200);
    localStorage.setItem(SEEN_KEY, JSON.stringify(next));
    return next;
  }), []);
  if (!stories.length) return null;
  return (
    <section aria-label="Hikâyeler" data-testid="site-stories" className="flex gap-4 overflow-x-auto pb-1">
      {stories.map((s, i) => {
        const cover = s.slides.find((x) => x.image_id);
        return (
          <button key={s.id} type="button" onClick={() => setOpen(i)} data-testid={`story-${i}`} className="w-[4.75rem] shrink-0 text-center">
            <span className={`block rounded-full p-[3px] ${seen.includes(s.id) ? "bg-slate-600" : "bg-gradient-to-tr from-amber-500 via-rose-500 to-violet-500"}`}>
              <span className="block aspect-square rounded-full border-[3px] border-page overflow-hidden bg-center bg-cover flex items-center justify-center text-white font-display text-xl font-black"
                style={cover ? { backgroundImage: `url(${mediaUrl(cover.image_id)})` } : { background: (THEMES[s.slides[0].theme] || THEMES.amber).bg }}>
                {!cover && s.title[0].toLocaleUpperCase("tr")}
              </span>
            </span>
            <span className="mt-1.5 block truncate text-xs text-slate-300">{s.title}</span>
          </button>
        );
      })}
      {open !== null && <Viewer stories={stories} start={open} onClose={close} onSeen={markSeen} onTab={onTab} />}
    </section>
  );
};

export default Stories;
