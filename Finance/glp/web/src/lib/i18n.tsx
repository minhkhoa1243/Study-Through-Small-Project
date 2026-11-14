"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { setFmtLang } from "./fmt";

/** Tùy chọn hiển thị của từng trình duyệt: ngôn ngữ (vi/en) và giao diện (sáng/tối/theo hệ thống). Lưu ở localStorage. */
export type Lang = "vi" | "en";
export type Theme = "light" | "dark" | "system";
type Ctx = {
  lang: Lang;
  setLang: (l: Lang) => void;
  tr: (vi: string, en: string) => string;
  theme: Theme;
  setTheme: (t: Theme) => void;
};
const I18n = createContext<Ctx>({ lang: "vi", setLang: () => {}, tr: (vi) => vi, theme: "system", setTheme: () => {} });

export const LANG_KEY = "glp-lang";
export const THEME_KEY = "glp-theme";

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, v: string) {
  try {
    localStorage.setItem(key, v);
  } catch {}
}

/** Đặt data-theme trên <html>; CSS đổi bảng màu theo thuộc tính này. */
export function applyTheme(t: Theme) {
  const dark = t === "dark" || (t === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>("vi");
  const [theme, setThemeState] = useState<Theme>("system");
  useEffect(() => {
    const l = read(LANG_KEY);
    if (l === "en" || l === "vi") setLangState(l);
    const t = read(THEME_KEY);
    if (t === "light" || t === "dark" || t === "system") setThemeState(t);
  }, []);
  setFmtLang(lang); // định dạng số/ngày đi theo ngôn ngữ ngay trong lần render này
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  useEffect(() => {
    applyTheme(theme);
    if (theme !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const on = () => applyTheme("system");
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [theme]);
  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    write(LANG_KEY, l);
  }, []);
  const setTheme = useCallback((t: Theme) => {
    setThemeState(t);
    write(THEME_KEY, t);
  }, []);
  const value = useMemo<Ctx>(() => ({ lang, setLang, tr: (vi, en) => (lang === "vi" ? vi : en), theme, setTheme }), [lang, setLang, theme, setTheme]);
  return <I18n.Provider value={value}>{children}</I18n.Provider>;
}

export const useI18n = () => useContext(I18n);

/** Chạy trước khi trang vẽ để không nháy nền sáng khi đang dùng giao diện tối. */
export const THEME_BOOT = `(function(){try{var t=localStorage.getItem("${THEME_KEY}")||"system";var d=t==="dark"||(t==="system"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.dataset.theme=d?"dark":"light";var l=localStorage.getItem("${LANG_KEY}");if(l)document.documentElement.lang=l}catch(e){}})();`;
