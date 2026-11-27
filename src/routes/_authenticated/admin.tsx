import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({
    meta: [
      { title: "Yönetim — NeonMine" },
      { name: "description", content: "NeonMine yönetim paneli." },
      { property: "og:title", content: "Yönetim — NeonMine" },
      { property: "og:description", content: "NeonMine yönetim paneli." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: AdminPage,
});

async function loadAdmin() {
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) return { isAdmin: false as const };
  const { data: role } = await supabase.from("user_roles").select("role").eq("user_id", u.user.id).eq("role", "admin").maybeSingle();
  if (!role) return { isAdmin: false as const };
  const [profiles, requests] = await Promise.all([
    supabase.from("profiles").select("id,email,display_name,created_at").order("created_at", { ascending: false }),
    supabase.from("withdrawal_requests").select("*").order("created_at", { ascending: false }),
  ]);
  if (profiles.error) throw profiles.error;
  if (requests.error) throw requests.error;
  return { isAdmin: true as const, profiles: profiles.data, requests: requests.data };
}

function AdminPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin"], queryFn: loadAdmin });
  const markPaid = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("withdrawal_requests").update({ status: "paid", paid_at: new Date().toISOString() }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin"] }),
  });

  if (q.isLoading) return <Shell><p className="text-muted-foreground">Yükleniyor…</p></Shell>;
  if (q.error) return <Shell><p className="text-destructive">Veriler yüklenemedi.</p></Shell>;
  if (!q.data?.isAdmin) return <Shell><p className="text-muted-foreground">Bu sayfaya erişim izniniz yok.</p></Shell>;

  const { profiles, requests } = q.data;
  const emailOf = (id: string) => profiles.find((p) => p.id === id)?.email ?? id.slice(0, 8);
  const pending = requests.filter((r) => r.status === "pending");
  const paid = requests.filter((r) => r.status === "paid");

  return (
    <Shell>
      <section className="rounded-3xl border border-border bg-card p-5">
        <h2 className="mb-3 font-bold">Bekleyen Çekim Talepleri ({pending.length})</h2>
        {pending.length === 0 && <p className="text-sm text-muted-foreground">Bekleyen talep yok.</p>}
        {pending.map((r) => (
          <div key={r.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-t border-border py-3 text-sm">
            <div className="min-w-0">
              <p className="truncate font-medium">{emailOf(r.user_id)}</p>
              <p className="font-mono text-accent">{Number(r.amount)} COIN</p>
              <p className="truncate font-mono text-xs text-muted-foreground">{r.address}</p>
              <p className="text-xs text-muted-foreground">{new Date(r.created_at).toLocaleString("tr-TR")}</p>
            </div>
            <button type="button" disabled={markPaid.isPending} onClick={() => markPaid.mutate(r.id)}
              className="shrink-0 rounded-xl bg-primary px-3 py-2 font-bold text-primary-foreground disabled:opacity-60">Ödendi</button>
          </div>
        ))}
      </section>

      {paid.length > 0 && (
        <section className="rounded-3xl border border-border bg-card p-5">
          <h2 className="mb-3 font-bold">Ödenenler ({paid.length})</h2>
          {paid.map((r) => (
            <div key={r.id} className="flex justify-between gap-3 border-t border-border py-2 text-sm">
              <span className="min-w-0 truncate">{emailOf(r.user_id)}</span>
              <span className="shrink-0 font-mono text-primary">{Number(r.amount)} COIN ✓</span>
            </div>
          ))}
        </section>
      )}

      <section className="rounded-3xl border border-border bg-card p-5">
        <h2 className="mb-3 font-bold">Kayıtlı Kullanıcılar ({profiles.length})</h2>
        {profiles.map((p) => (
          <div key={p.id} className="flex justify-between gap-3 border-t border-border py-2 text-sm">
            <span className="min-w-0 truncate">{p.email}</span>
            <span className="shrink-0 text-xs text-muted-foreground">{new Date(p.created_at).toLocaleDateString("tr-TR")}</span>
          </div>
        ))}
      </section>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-screen bg-background px-4 py-6 text-foreground">
      <div className="mx-auto max-w-2xl space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold text-primary text-glow">Yönetim Paneli</h1>
          <Link to="/" className="text-sm text-muted-foreground underline">Uygulamaya dön</Link>
        </div>
        {children}
      </div>
    </main>
  );
}
