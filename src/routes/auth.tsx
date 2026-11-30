import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";
import { LanguageToggle, useLanguage } from "@/lib/language";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Sign In — NeonMine" },
      { name: "description", content: "Sign in to your NeonMine account or create a new one." },
      { property: "og:title", content: "Sign In — NeonMine" },
      { property: "og:description", content: "Sign in to your NeonMine account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setMsg(null);
    if (mode === "in") {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      setBusy(false);
      if (error) return setMsg(t("Incorrect email or password.", "E-posta veya şifre hatalı."));
      navigate({ to: "/" });
    } else {
      const { error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: window.location.origin } });
      setBusy(false);
      if (error) return setMsg(t("Sign-up failed. Check your details and try again.", "Kayıt başarısız. Bilgilerinizi kontrol edip tekrar deneyin."));
      setMsg(t("Account created. Check your email to confirm it.", "Kayıt alındı. Hesabınızı onaylamak için e-postanızı kontrol edin."));
    }
  };

  const google = async () => {
    const r = await lovable.auth.signInWithOAuth("google", { redirect_uri: window.location.origin });
    if (r.error) return setMsg(t("Google sign-in failed.", "Google ile giriş yapılamadı."));
    if (r.redirected) return;
    navigate({ to: "/" });
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 text-foreground">
      <div className="w-full max-w-sm space-y-4 rounded-3xl border border-border bg-card p-6">
        <div className="flex justify-end"><LanguageToggle /></div>
        <h1 className="text-center text-2xl font-bold text-primary text-glow">NeonMine</h1>
        <p className="text-center text-sm text-muted-foreground">{mode === "in" ? t("Sign in to your account", "Hesabınıza giriş yapın") : t("Create a new account", "Yeni hesap oluşturun")}</p>
        <button type="button" onClick={google}
          className="flex w-full items-center justify-center gap-[10px] rounded-xl border border-[#8E918F] bg-[#131314] px-3 py-2 text-sm font-medium text-[#E3E3E3]">
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/></svg>
          {t("Continue with Google", "Google ile devam et")}
        </button>
        <form onSubmit={submit} className="space-y-3">
          <label className="block text-sm">{t("Email", "E-posta")}
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded-xl border border-input bg-secondary px-3 py-2 text-sm outline-hidden focus:border-primary" />
          </label>
          <label className="block text-sm">{t("Password", "Şifre")}
            <input type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)}
              className="mt-1 w-full rounded-xl border border-input bg-secondary px-3 py-2 text-sm outline-hidden focus:border-primary" />
          </label>
          <button type="submit" disabled={busy} className="w-full rounded-2xl bg-primary py-3 font-bold text-primary-foreground disabled:opacity-60">
            {mode === "in" ? t("Sign In", "Giriş Yap") : t("Sign Up", "Kayıt Ol")}
          </button>
        </form>
        {msg && <p className="text-center text-sm text-accent">{msg}</p>}
        <button type="button" onClick={() => setMode(mode === "in" ? "up" : "in")} className="w-full text-sm text-muted-foreground underline">
          {mode === "in" ? t("No account? Sign up", "Hesabınız yok mu? Kayıt olun") : t("Already have an account? Sign in", "Zaten hesabınız var mı? Giriş yapın")}
        </button>
      </div>
    </main>
  );
}
