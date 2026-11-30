import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getAdminData, payWithdrawal } from "@/lib/account.functions";
import { Button } from "@/components/ui/button";
import { LanguageToggle, useLanguage } from "@/lib/language";

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({
    meta: [
      { title: "Admin — NeonMine" },
      { name: "description", content: "NeonMine admin panel." },
      { property: "og:title", content: "Admin — NeonMine" },
      { property: "og:description", content: "NeonMine admin panel." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: AdminPage,
});

function AdminPage() {
  const qc = useQueryClient();
  const { t, locale } = useLanguage();
  const load = useServerFn(getAdminData);
  const pay = useServerFn(payWithdrawal);
  const q = useQuery({ queryKey: ["admin"], queryFn: () => load(), retry: false });
  const markPaid = useMutation({
    mutationFn: async (id: string) => {
      return pay({ data: { id } });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin"] }),
  });

  if (q.isLoading) return <Shell><p className="text-muted-foreground">{t("Loading…", "Yükleniyor…")}</p></Shell>;
  if (q.error) return <Shell><p className="text-destructive">{t("Data could not load.", "Veriler yüklenemedi.")}</p></Shell>;
  if (!q.data?.isAdmin) return <Shell><p className="text-muted-foreground">{t("You do not have access to this page.", "Bu sayfaya erişim izniniz yok.")}</p></Shell>;

  const { profiles, requests } = q.data;
  const emailOf = (id: string) => profiles.find((p) => p.id === id)?.email ?? id.slice(0, 8);
  const pending = requests.filter((r) => r.status === "pending");
  const paid = requests.filter((r) => r.status === "paid");

  return (
    <Shell>
      {markPaid.error && <p role="alert" className="text-sm text-destructive">{t("You cannot mark this request paid, or it is no longer pending.", "Bu talebi ödendi olarak işaretleme yetkiniz yok veya talep artık beklemiyor.")}</p>}
      <section className="rounded-3xl border border-border bg-card p-5">
        <h2 className="mb-3 font-bold">{t("Pending Withdrawals", "Bekleyen Çekim Talepleri")} ({pending.length})</h2>
        {pending.length === 0 && <p className="text-sm text-muted-foreground">{t("No pending requests.", "Bekleyen talep yok.")}</p>}
        {pending.map((r) => (
          <div key={r.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-t border-border py-3 text-sm">
            <div className="min-w-0">
              <p className="truncate font-medium">{emailOf(r.user_id)}</p>
              <p className="font-mono text-accent">{Number(r.amount)} COIN</p>
              <p className="truncate font-mono text-xs text-muted-foreground">{r.address}</p>
              <p className="text-xs text-muted-foreground">{new Date(r.created_at).toLocaleString(locale)}</p>
            </div>
            <Button type="button" disabled={markPaid.isPending} onClick={() => markPaid.mutate(r.id)}
              className="shrink-0 rounded-xl bg-primary px-3 py-2 font-bold text-primary-foreground disabled:opacity-60">{t("Mark Paid", "Ödendi")}</Button>
          </div>
        ))}
      </section>

      {paid.length > 0 && (
        <section className="rounded-3xl border border-border bg-card p-5">
          <h2 className="mb-3 font-bold">{t("Paid", "Ödenenler")} ({paid.length})</h2>
          {paid.map((r) => (
            <div key={r.id} className="flex justify-between gap-3 border-t border-border py-2 text-sm">
              <span className="min-w-0 truncate">{emailOf(r.user_id)}</span>
              <span className="shrink-0 font-mono text-primary">{Number(r.amount)} COIN ✓</span>
            </div>
          ))}
        </section>
      )}

      <section className="rounded-3xl border border-border bg-card p-5">
        <h2 className="mb-3 font-bold">{t("Registered Users", "Kayıtlı Kullanıcılar")} ({profiles.length})</h2>
        {profiles.map((p) => (
          <div key={p.id} className="flex justify-between gap-3 border-t border-border py-2 text-sm">
            <span className="min-w-0 truncate">{p.email}</span>
            <span className="shrink-0 text-xs text-muted-foreground">{new Date(p.created_at).toLocaleDateString(locale)}</span>
          </div>
        ))}
      </section>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  const { t } = useLanguage();
  return (
    <main className="min-h-screen bg-background px-4 py-6 text-foreground">
      <div className="mx-auto max-w-2xl space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold text-primary text-glow">{t("Admin Panel", "Yönetim Paneli")}</h1>
          <div className="flex shrink-0 items-center gap-3"><Link to="/" className="text-sm text-muted-foreground underline">{t("Back to app", "Uygulamaya dön")}</Link><LanguageToggle /></div>
        </div>
        {children}
      </div>
    </main>
  );
}
