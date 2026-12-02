import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { TRANSLATIONS } from "@/lib/translations";

export const LANGUAGES = [
  { code: "en", label: "English", locale: "en-US" },
  { code: "tr", label: "Türkçe", locale: "tr-TR" },
  { code: "ar", label: "العربية", locale: "ar" },
  { code: "ru", label: "Русский", locale: "ru-RU" },
  { code: "de", label: "Deutsch", locale: "de-DE" },
  { code: "es", label: "Español", locale: "es-ES" },
  { code: "fr", label: "Français", locale: "fr-FR" },
  { code: "hi", label: "हिन्दी", locale: "hi-IN" },
  { code: "zh", label: "中文", locale: "zh-CN" },
] as const;
export type Language = (typeof LANGUAGES)[number]["code"];
const isLanguage = (v: unknown): v is Language => LANGUAGES.some((l) => l.code === v);
const LanguageContext = createContext({ language: "en" as Language, setLanguage: (_language: Language) => {} });
export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<Language>("en");
  useEffect(() => {
    try { const saved = localStorage.getItem("neonmine-language"); if (isLanguage(saved)) setLanguage(saved); } catch { /* Preferences are optional. */ }
  }, []);
  useEffect(() => { document.documentElement.lang = language; document.documentElement.dir = language === "ar" ? "rtl" : "ltr"; }, [language]);
  return <LanguageContext.Provider value={{ language, setLanguage: (next) => {
    setLanguage(next);
    try { localStorage.setItem("neonmine-language", next); } catch { /* Keep the current session preference. */ }
  } }}>{children}</LanguageContext.Provider>;
}
export function useLanguage() {
  const { language } = useContext(LanguageContext);
  const locale = LANGUAGES.find((l) => l.code === language)?.locale ?? "en-US";
  const t = (en: string, tr: string, vars?: Record<string, string | number>) => {
    let s = language === "en" ? en : language === "tr" ? tr : TRANSLATIONS[language]?.[en] ?? en;
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
    return s;
  };
  return { language, locale, t };
}
export function LanguageToggle() {
  const { language, setLanguage } = useContext(LanguageContext);
  return <select aria-label="Language" value={language} onChange={(e) => { if (isLanguage(e.target.value)) setLanguage(e.target.value); }}
    className="h-8 shrink-0 rounded-md border border-input bg-background px-2 font-mono text-xs text-primary">
    {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.code.toUpperCase()} · {l.label}</option>)}
  </select>;
}
