import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { ShieldCheck, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { reviewActivity } from "@/lib/account.functions";
import { reviewSchema } from "@/lib/account-schema";
import type { Tables } from "@/integrations/supabase/types";
import { useLanguage } from "@/lib/language";

type Review = Pick<Tables<"activity_reviews">, "id" | "status" | "result" | "created_at" | "note">;
export function ActivityReview({ reviews }: { reviews: Review[] }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = useServerFn(reviewActivity);
  const qc = useQueryClient();
  const { t, language, locale } = useLanguage();
  return <section className="space-y-3 border-t border-border pt-5">
    <h2 className="flex items-center gap-2 font-bold text-accent"><ShieldCheck size={18} />{t("Account Activity Review", "Hesap Hareketleri İncelemesi")}</h2>
    <form className="space-y-3" onSubmit={async (event) => {
      event.preventDefault(); setBusy(true); setError(null);
      try {
        const response = await submit({ data: { note, language } });
        if (!response.ok) setError(t("The review could not finish. Your note was kept; try again later.", "İnceleme şu anda tamamlanamadı. Notunuz korundu; daha sonra tekrar gönderebilirsiniz."));
        else setNote("");
      } catch { setError(t("Review could not be sent. You can submit one per minute.", "İnceleme gönderilemedi. Dakikada bir inceleme gönderebilirsiniz.")); }
      finally { setBusy(false); void qc.invalidateQueries({ queryKey: ["account"] }); }
    }}>
      <label className="block text-sm">{t("Review note (optional)", "İnceleme notu (isteğe bağlı)")}
        <textarea aria-label={t("Review note", "İnceleme notu")} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} rows={3}
          className="mt-2 w-full resize-y rounded-lg border border-input bg-secondary p-3 text-sm" />
      </label>
      <p className="text-xs text-muted-foreground">{t("Your last 100 account events and your note are reviewed by AI. The result is an assessment, not proof of fraud.", "Gönderdiğinizde son 100 hesap hareketiniz ve notunuz AI ile incelenir. Sonuç bir değerlendirmedir, kesin hile tespiti değildir.")}</p>
      <Button type="submit" disabled={busy} className="w-full"><Send />{busy ? t("Reviewing…", "İnceleniyor…") : t("Send My Activity for Review", "Hareketlerimi İncelemeye Gönder")}</Button>
    </form>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {reviews.map((review) => {
      const parsed = reviewSchema.safeParse(review.result);
      return <article key={review.id} className="space-y-2 rounded-lg border border-border bg-card p-4">
        <p className="text-xs text-muted-foreground">{new Date(review.created_at).toLocaleString(locale)}</p>
        {parsed.success ? <>
          <p className="font-semibold text-accent">{{ low: t("Low risk", "Düşük risk"), medium: t("Medium risk", "Orta risk"), high: t("High risk", "Yüksek risk"), insufficient_data: t("Insufficient data", "Yetersiz veri") }[parsed.data.risk]}</p>
          <p className="text-sm">{parsed.data.summary}</p>
          {parsed.data.issues.map((issue, i) => <div key={i} className="border-t border-border pt-2 text-sm"><p>{issue.explanation}</p><p className="mt-1 break-words text-xs text-muted-foreground">{issue.evidence}</p></div>)}
          <p className="text-sm text-muted-foreground">{parsed.data.recommendation}</p>
        </> : <p className="text-sm text-muted-foreground">{review.status === "pending" ? t("Review pending…", "İnceleme bekleniyor…") : t("Review could not finish.", "İnceleme tamamlanamadı.")}</p>}
      </article>;
    })}
  </section>;
}