import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

export type Language = "en" | "tr";
const LanguageContext = createContext({ language: "en" as Language, setLanguage: (_language: Language) => {} });
export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<Language>("en");
  useEffect(() => {
    try { if (localStorage.getItem("neonmine-language") === "tr") setLanguage("tr"); } catch { /* Preferences are optional. */ }
  }, []);
  useEffect(() => { document.documentElement.lang = language; }, [language]);
  return <LanguageContext.Provider value={{ language, setLanguage: (next) => {
    setLanguage(next);
    try { localStorage.setItem("neonmine-language", next); } catch { /* Keep the current session preference. */ }
  } }}>{children}</LanguageContext.Provider>;
}
export function useLanguage() {
  const { language } = useContext(LanguageContext);
  return { language, locale: language === "en" ? "en-US" : "tr-TR", t: (en: string, tr: string) => language === "en" ? en : tr };
}
export function LanguageToggle() {
  const { language, setLanguage } = useContext(LanguageContext);
  return <Button variant="outline" size="sm" aria-label={language === "en" ? "Switch to Turkish" : "İngilizceye geç"}
    onClick={() => setLanguage(language === "en" ? "tr" : "en")} className="shrink-0 font-mono">
    <span className={language === "en" ? "text-primary" : "text-muted-foreground"}>EN</span>
    <span className="text-muted-foreground">/</span>
    <span className={language === "tr" ? "text-primary" : "text-muted-foreground"}>TR</span>
  </Button>;
}