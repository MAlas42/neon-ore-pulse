import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { MIN_WITHDRAW } from "@/lib/withdrawal";
import { supabase } from "@/integrations/supabase/client";
import { AD_TASK_REWARD, DAILY_REWARD } from "@/lib/rewards";
import { BOOST, MINING_UNITS } from "@/lib/mining";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { changeAccount } from "@/lib/account.functions";
import { AD_TASKS, type AccountAction } from "@/lib/account-schema";
import { useAccountAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { ActivityReview } from "@/components/activity-review";

type Tab = "kazim" | "gorevler" | "cuzdan";

export const Route = createFileRoute("/")({
  validateSearch: (search: Record<string, unknown>): { tab?: Tab } => {
    const t = search["tab"];
    return t === "gorevler" || t === "cuzdan" ? { tab: t } : {};
  },
  head: () => ({
    meta: [
      { title: "NeonMine — Bulut Madenciliği Simülasyonu" },
      { name: "description", content: "25 adet 24 saatlik kazım birimini çalıştır, reklam izleyerek hızını artır, görevleri tamamla ve kazancını cüzdanında takip et." },
      { property: "og:title", content: "NeonMine — Bulut Madenciliği Simülasyonu" },
      { property: "og:description", content: "25 adet 24 saatlik kazım birimi, hız artırma ve cüzdan takibi." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const COIN_USD = 12;
const USD_TRY = 34;
type State = {
  balance: number; since: number; sessions: number[]; boosts: number;
  lastDaily: string | null; adTasksDay: string | null; adTasksDone: number;
  withdrawals: { amount: number; address: string; date: number; status: string }[];
};
const initial: State = { balance: 0, since: 0, sessions: [], boosts: 0, lastDaily: null, adTasksDay: null, adTasksDone: 0, withdrawals: [] };
const today = () => new Date().toISOString().slice(0, 10);

function fmtTime(ms: number) {
  const t = Math.max(0, Math.floor(ms / 1000));
  const h = String(Math.floor(t / 3600)).padStart(2, "0");
  const m = String(Math.floor((t % 3600) / 60)).padStart(2, "0");
  const sec = String(t % 60).padStart(2, "0");
  return `${h}:${m}:${sec}`;
}

function Index() {
  const { tab = "kazim" } = Route.useSearch();
  const { session, ready } = useAccountAuth();
  const change = useServerFn(changeAccount);
  const qc = useQueryClient();
  const key = ["account", session?.user.id];
  const q = useQuery({
    queryKey: key, enabled: !!session,
    queryFn: () => change({ data: { action: "sync", requestId: crypto.randomUUID() } }),
    refetchInterval: (query) => query.state.data?.account.active ? 1000 : 5000,
    refetchOnWindowFocus: true, retry: false,
  });
  const [pending, setPending] = useState(false);
  const [now, setNow] = useState(0);
  const [ad, setAd] = useState<null | { left: number; ticket: string; kind: "begin_boost" | "begin_ad"; onDone: () => void }>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const actionLock = useRef(false);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);
  useEffect(() => { setAd(null); }, [session?.user.id]);
  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 4000);
  }, []);
  const act = async (input: Omit<AccountAction, "requestId">) => {
    if (!session) { notify("Devam etmek için giriş yapın."); return null; }
    if (actionLock.current) return null;
    actionLock.current = true; setPending(true);
    await qc.cancelQueries({ queryKey: key });
    try {
      const result = await change({ data: { ...input, requestId: crypto.randomUUID() } });
      qc.setQueryData(key, result);
      return result.account;
    } catch (err) { notify(err instanceof Error ? err.message : "İşlem tamamlanamadı."); return null; }
    finally { actionLock.current = false; setPending(false); void qc.invalidateQueries({ queryKey: key }); }
  };
  const watchAd = async (kind: "begin_boost" | "begin_ad") => {
    const result = await act({ action: kind });
    if (!result?.ad_id) return;
    const ticket = result.ad_id;
    setAd({ left: 5, ticket, kind, onDone: () => {
      void act({ action: "finish_ad", ticket }).then((done) => {
        if (done) notify(kind === "begin_boost" ? `Hız artırıldı! +${BOOST} TH/s` : `Görev tamamlandı: +${AD_TASK_REWARD} COIN`);
      });
    } });
  };
  useEffect(() => {
    if (!ad) return;
    if (ad.left <= 0) { setAd(null); ad.onDone(); return; }
    const id = setTimeout(() => setAd((a) => a ? { ...a, left: a.left - 1 } : null), 1050);
    return () => clearTimeout(id);
  }, [ad]);
  const account = q.data?.account;
  const state: State = account ? {
    balance: account.balance, since: account.since, sessions: account.sessions, boosts: account.boosts,
    lastDaily: account.last_daily, adTasksDay: account.ad_tasks_day, adTasksDone: account.ad_tasks_done,
    withdrawals: (q.data?.withdrawals ?? []).map((w) => ({ amount: w.amount, address: w.address, date: new Date(w.created_at).getTime(), status: w.status })),
  } : initial;
  const active = account?.active ?? 0;
  const balance = account?.balance ?? 0;
  const speed = account?.speed ?? 0;
  const locked = !account || pending || !!ad;
  return <div className="min-h-screen bg-background text-foreground">
    <div className="mx-auto max-w-md px-4 pb-28 pt-6">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="font-bold text-primary">NeonMine</h1>
        {session ? <Button variant="ghost" size="sm" onClick={() => { void supabase.auth.signOut(); }}>Çıkış Yap</Button> : <Button asChild size="sm"><Link to="/auth">Giriş Yap</Link></Button>}
      </div>
      <header className="mb-6 rounded-3xl border border-border bg-card p-5 text-center">
        <p className="text-xs uppercase tracking-[0.25em] text-muted-foreground">Toplam Bakiye</p>
        <p aria-label="COIN bakiyesi" className="mt-2 break-words font-mono text-3xl font-bold tabular-nums text-primary text-glow sm:text-4xl">{balance.toFixed(8)} <span className="text-lg text-accent">COIN</span></p>
        <p className="mt-2 text-sm text-muted-foreground">Aktif Hız: <span className="font-semibold text-accent">{speed.toFixed(1)} TH/s</span></p>
        <p className="mt-1 text-xs text-muted-foreground">Aktif Kazım: <span className="font-semibold text-primary">{active}/{MINING_UNITS}</span> birim</p>
      </header>
      {!ready || (session && q.isLoading) ? <p role="status" className="mb-4 text-sm text-muted-foreground">Hesabınız yükleniyor…</p> : !session ? <p className="mb-4 text-sm text-accent">Kazıma devam etmek için giriş yapın.</p> : null}
      {q.error && <div role="alert" className="mb-4 text-sm text-destructive">Hesabınız yüklenemedi. <Button variant="link" onClick={() => { void q.refetch(); }}>Tekrar Dene</Button></div>}
      <fieldset disabled={locked} className="min-w-0 space-y-4">
        {tab === "kazim" && <MiningTab state={state} now={now} active={active}
          onStart={() => { void act({ action: "start" }); }} onStartAll={() => { void act({ action: "start_all" }); }} onBoost={() => { void watchAd("begin_boost"); }} />}
        {tab === "gorevler" && <TasksTab state={state} watchAd={() => { void watchAd("begin_ad"); }}
          claimDaily={() => { void act({ action: "daily" }).then((done) => { if (done) notify(`Günlük ödül alındı: +${DAILY_REWARD} COIN`); }); }} notify={notify} />}
        {tab === "cuzdan" && <WalletTab balance={balance} withdrawals={state.withdrawals} onWithdraw={async (amount, address) => {
          const result = await act({ action: "withdraw", amount, address });
          if (result) notify("Çekim talebiniz alındı. İncelemeye gönderildi.");
        }} notify={notify} />}
      </fieldset>
      {tab === "gorevler" && session && account && <div className="mt-6"><ActivityReview reviews={q.data?.reviews ?? []} /></div>}
    </div>
    <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card/95 backdrop-blur">
      <div className="mx-auto grid max-w-md grid-cols-3">
        {([["kazim", "Kazım", "⛏"], ["gorevler", "Görevler", "✓"], ["cuzdan", "Cüzdan", "◈"]] as const).map(([id, label, icon]) => <Link key={id} to="/" search={id === "kazim" ? {} : { tab: id }} className={`flex flex-col items-center gap-1 py-3 text-xs font-medium transition-colors ${tab === id ? "text-primary" : "text-muted-foreground"}`}><span className="text-lg leading-none">{icon}</span>{label}</Link>)}
      </div>
    </nav>
    {ad && <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/90 p-6 backdrop-blur" role="dialog" aria-label="Reklam">
      <div className="w-full max-w-sm rounded-3xl border border-accent bg-card p-6 text-center glow-accent">
        <p className="text-xs uppercase tracking-widest text-muted-foreground">Sponsorlu</p>
        <div className="my-5 flex h-40 items-center justify-center rounded-2xl bg-secondary"><div><p className="text-2xl font-bold text-accent">CryptoMax Pro</p><p className="mt-1 text-sm text-muted-foreground">Geleceğin borsası. Şimdi keşfet!</p></div></div>
        <p className="text-sm text-muted-foreground">Reklam bitimine</p><p className="font-mono text-4xl font-bold text-primary">{ad.left}</p>
      </div>
    </div>}
    {toast && <div className="fixed inset-x-4 top-4 z-[60] mx-auto max-w-md rounded-2xl border border-primary bg-card px-4 py-3 text-center text-sm font-medium text-primary glow-primary" role="status">{toast}</div>}
  </div>;
}

function MiningTab({ state, now, active, onStart, onStartAll, onBoost }: {
  state: State; now: number; active: number;
  onStart: () => void; onStartAll: () => void; onBoost: () => void;
}) {
  const anim = active ? "" : "paused";
  const full = active >= MINING_UNITS;
  const nextEnd = active ? Math.min(...state.sessions.filter((e) => e > now)) : 0;

  return (
    <section className="space-y-6">
      <div className="relative mx-auto flex h-64 w-64 items-center justify-center">
        <div className={`absolute inset-0 rounded-full border-2 border-dashed border-primary/60 animate-spin-slow ${anim}`} />
        <div className={`absolute inset-6 rounded-full border-4 border-transparent border-t-accent border-b-accent animate-spin-rev ${anim}`} />
        <div className={`absolute inset-12 rounded-full border border-primary/40 animate-spin-slow ${anim}`} />
        <div className={`h-24 w-24 rounded-full bg-primary glow-primary ${active ? "animate-core" : "opacity-40"}`}
          style={{ background: "radial-gradient(circle, var(--foreground) 0%, var(--primary) 35%, color-mix(in oklab, var(--primary) 20%, transparent) 75%)" }} />
      </div>

      <div className="rounded-3xl border border-border bg-card p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-bold text-accent">24 Saatlik Kazım</h2>
          <span className="font-mono text-xs text-muted-foreground">{active}/{MINING_UNITS} aktif</span>
        </div>

        {active > 0 && (
          <div className="mb-4 rounded-2xl border border-primary/50 bg-primary/5 p-4 text-center">
            <p className="text-xs uppercase tracking-widest text-muted-foreground">Sonraki Bitiş</p>
            <p className="mt-1 font-mono text-3xl font-bold tabular-nums text-primary">{fmtTime(nextEnd - now)}</p>
            <p className="mt-1 text-xs text-muted-foreground">Kazım aktif — bakiyeniz her saniye artıyor</p>
          </div>
        )}

        <div className="mt-4 space-y-2">
          <Button onClick={onStart} disabled={full}
            className="h-auto w-full whitespace-normal rounded-3xl bg-primary py-5 text-lg font-extrabold tracking-wide text-primary-foreground glow-primary transition-transform active:scale-95 disabled:bg-secondary disabled:text-muted-foreground disabled:shadow-none">
            {full ? "TÜM BİRİMLER AKTİF" : "KAZIMI BAŞLAT (24 Saat)"}
          </Button>
          <Button onClick={onStartAll} disabled={full}
            className="h-auto w-full whitespace-normal rounded-2xl border border-accent bg-accent/10 py-3 font-bold text-accent transition-transform active:scale-95 disabled:border-border disabled:bg-secondary disabled:text-muted-foreground">
            ⚡ Tümünü Başlat ({MINING_UNITS} Birim)
          </Button>
        </div>
      </div>

      <div className="rounded-3xl border border-border bg-card p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-bold text-accent">⚡ Hız Artır (Boost)</h2>
          <span className="text-xs text-muted-foreground">Aktif boost: {state.boosts}</span>
        </div>
        <p className="mb-4 text-sm text-muted-foreground">Kısa bir reklam izleyerek bu oturum boyunca kazım hızını artır.</p>
        <Button onClick={onBoost}
          className="h-auto w-full whitespace-normal rounded-2xl border border-accent bg-accent/10 py-3 font-bold text-accent transition-transform active:scale-95">
          ▶ Reklam İzle (+5 TH/s Hız Kazan)
        </Button>
      </div>
    </section>
  );
}

function TasksTab({ state, watchAd, claimDaily, notify }: {
  state: State; watchAd: () => void;
  claimDaily: () => void; notify: (m: string) => void;
}) {
  const d = today();
  const dailyDone = state.lastDaily === d;
  const adsDone = state.adTasksDay === d ? state.adTasksDone : 0;
  const invite = "https://neonmine.app/davet/NM7X42";

  return (
    <section className="space-y-4">
      <h2 className="text-lg font-bold">Görevler</h2>
      <TaskCard title="Günlük Giriş Ödülü" desc={`Her gün giriş yap, +${DAILY_REWARD} COIN kazan.`}
        action={dailyDone ? "Alındı ✓" : "Ödülü Al"} disabled={dailyDone}
        onClick={claimDaily} />

      <div className="rounded-3xl border border-border bg-card p-5">
        <h3 className="font-bold">Arkadaşını Davet Et</h3>
        <p className="mt-1 text-sm text-muted-foreground">Davet ettiğin her arkadaş için %10 kazım bonusu.</p>
        <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] gap-2">
          <input readOnly value={invite} aria-label="Davet linki"
            className="min-w-0 rounded-xl border border-input bg-secondary px-3 py-2 font-mono text-xs" />
          <Button onClick={() => { void navigator.clipboard?.writeText(invite); notify("Davet linki kopyalandı!"); }}
            className="shrink-0 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground">Kopyala</Button>
        </div>
      </div>

      <TaskCard title={`Ekstra Reklam İzle (${adsDone}/${AD_TASKS})`} desc={`Her reklam için +${AD_TASK_REWARD} COIN. Günlük ${AD_TASKS} hak.`}
        action={adsDone >= AD_TASKS ? "Tamamlandı ✓" : "▶ İzle"} disabled={adsDone >= AD_TASKS} gold
        onClick={watchAd} />
    </section>
  );
}

function TaskCard({ title, desc, action, disabled, onClick, gold }: {
  title: string; desc: string; action: string; disabled: boolean; onClick: () => void; gold?: boolean;
}) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-3xl border border-border bg-card p-5">
      <div className="min-w-0">
        <h3 className="font-bold">{title}</h3>
        <p className="mt-1 text-sm text-muted-foreground">{desc}</p>
      </div>
      <Button onClick={onClick} disabled={disabled}
        className={`shrink-0 rounded-xl px-4 py-2 text-sm font-bold disabled:bg-secondary disabled:text-muted-foreground ${gold ? "bg-accent text-accent-foreground" : "bg-primary text-primary-foreground"}`}>
        {action}
      </Button>
    </div>
  );
}

function WalletTab({ balance, withdrawals, onWithdraw, notify }: {
  balance: number; withdrawals: State["withdrawals"]; onWithdraw: (a: number, addr: string) => void | Promise<void>; notify: (m: string) => void;
}) {
  const [address, setAddress] = useState("");
  const [amount, setAmount] = useState("");
  const usd = balance * COIN_USD;
  const pct = Math.min(100, (balance / MIN_WITHDRAW) * 100);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const a = Number(amount);
    if (address.trim().length < 10) return notify("Geçerli bir cüzdan adresi girin.");
    if (!(a >= MIN_WITHDRAW)) return notify(`Minimum çekim ${MIN_WITHDRAW} COIN.`);
    if (a > balance) return notify("Yetersiz bakiye.");
    onWithdraw(a, address.trim());
    setAmount(""); setAddress("");
  };

  return (
    <section className="space-y-4">
      <h2 className="text-lg font-bold">Cüzdan</h2>
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-3xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">USD Karşılığı</p>
          <p className="mt-1 font-mono text-xl font-bold text-primary">${usd.toFixed(4)}</p>
        </div>
        <div className="rounded-3xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">TL Karşılığı</p>
          <p className="mt-1 font-mono text-xl font-bold text-accent">₺{(usd * USD_TRY).toFixed(3)}</p>
        </div>
      </div>

      <div className="rounded-3xl border border-border bg-card p-5">
        <div className="flex justify-between text-sm">
          <span>Minimum çekim limiti</span>
          <span className="font-mono text-accent">{balance.toFixed(5)} / {MIN_WITHDRAW}</span>
        </div>
        <div className="mt-3 h-3 overflow-hidden rounded-full bg-secondary">
          <div className="h-full rounded-full bg-primary glow-primary" style={{ width: `${pct}%` }} />
        </div>
        <p className="mt-2 text-xs text-muted-foreground">%{pct.toFixed(1)} tamamlandı</p>
      </div>

      <form onSubmit={submit} className="space-y-3 rounded-3xl border border-border bg-card p-5">
        <h3 className="font-bold">Çekim Talebi Oluştur</h3>
        <label className="block text-sm">Cüzdan Adresi
          <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="0x..."
            className="mt-1 w-full rounded-xl border border-input bg-secondary px-3 py-2 font-mono text-sm outline-hidden focus:border-primary" />
        </label>
        <label className="block text-sm">Miktar (COIN)
          <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder={String(MIN_WITHDRAW)}
            className="mt-1 w-full rounded-xl border border-input bg-secondary px-3 py-2 font-mono text-sm outline-hidden focus:border-primary" />
        </label>
        <Button type="submit" disabled={balance < MIN_WITHDRAW}
          className="h-auto w-full whitespace-normal rounded-2xl bg-primary py-3 font-bold text-primary-foreground disabled:bg-secondary disabled:text-muted-foreground">
          Çekim Talebi Oluştur
        </Button>
      </form>

      {withdrawals.length > 0 && (
        <div className="rounded-3xl border border-border bg-card p-5">
          <h3 className="mb-2 font-bold">Talepler</h3>
          {withdrawals.map((w) => (
            <div key={w.date} className="flex justify-between border-t border-border py-2 text-sm">
              <span className="font-mono">{w.amount} COIN</span><span className="text-accent">{w.status === "paid" ? "Ödendi" : "Beklemede"}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
