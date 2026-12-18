import { useCallback, useEffect, useState } from "react";

// İki seçenekli tema: "dark" (varsayılan) ya da "light". Seçim tarayıcıda saklanır;
// public/index.html'deki küçük betik ilk boyamadan önce aynı sınıfı koyar (yanıp sönme olmasın).
export const THEME_KEY = "theme";
const META_COLOR = { dark: "#090d16", light: "#f4f6fa" };

export const readTheme = () => (localStorage.getItem(THEME_KEY) === "light" ? "light" : "dark");

export const applyTheme = (theme) => {
  const root = document.documentElement;
  root.classList.remove("light", "dark");
  root.classList.add(theme);
  root.style.colorScheme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", META_COLOR[theme]);
};

export const useTheme = () => {
  const [theme, setTheme] = useState(readTheme);
  useEffect(() => { applyTheme(theme); }, [theme]);
  // Başka sekmede değişirse bu sekme de uysun
  useEffect(() => {
    const onStorage = (e) => { if (e.key === THEME_KEY) setTheme(readTheme()); };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  const toggle = useCallback(() => setTheme((t) => {
    const next = t === "dark" ? "light" : "dark";
    localStorage.setItem(THEME_KEY, next);
    return next;
  }), []);
  return { theme, toggle };
};
