import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { MIN_WITHDRAW, WALLET_PAUSED } from "@/lib/withdrawal";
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
import { LanguageToggle, useLanguage } from "@/lib/language";
import { watchRewardedAd } from "@/lib/monetag";

type Tab = "kazim" | "gorevler" | "cuzdan";

export const Route = createFileRoute("/")({
  validateSearch: (search: Record<string, unknown>): { tab?: Tab } => {
    const t = search["tab"];
    return t === "gorevler" || t === "cuzdan" ? { tab: t } : {};
  },
  head: () => ({
    meta: [
      { title: "NeonMine — Cloud Mining Simulator" },
      { name: "description", content: "Run 25 mining units for 24 hours, watch ads to boost speed, complete tasks and track earnings in your wallet." },
      { property: "og:title", content: "NeonMine — Cloud Mining Simulator" },
      { property: "og:description", content: "25 24-hour mining units, speed boosts and wallet tracking." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const COIN_USD = 0.01;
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
  const [adBusy, setAdBusy] = useState(false);
  const { t } = useLanguage();
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const actionLock = useRef(false);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);
  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 4000);
  }, []);
  const act = async (input: Omit<AccountAction, "requestId">) => {
    if (!session) { notify(t("Sign in to continue.", "Devam etmek için giriş yapın.")); return null; }
    if (actionLock.current) return null;
    actionLock.current = true; setPending(true);
    await qc.cancelQueries({ queryKey: key });
    try {
      const result = await change({ data: { ...input, requestId: crypto.randomUUID() } });
      qc.setQueryData(key, result);
      return result.account;
    } catch { notify(t("Action failed. Check your limits and balance, then try again.", "İşlem tamamlanamadı. Haklarınızı ve bakiyenizi kontrol edip tekrar deneyin.")); return null; }
    finally { actionLock.current = false; setPending(false); void qc.invalidateQueries({ queryKey: key }); }
  };
  const watchAd = async (kind: "begin_boost" | "begin_ad") => {
    const before = q.data?.account;
    const started = await act({ action: kind });
    if (!started?.ad_id) return;
    setAdBusy(true);
    try {
      try { await watchRewardedAd(started.ad_id, kind); }
      catch { notify(t("Ad was closed or failed. No reward was given.", "Reklam kapatıldı veya hata oluştu. Ödül verilmedi.")); return; }
      // The reward is credited by Monetag's server confirmation; wait for it to appear.
      for (let i = 0; i < 8; i++) {
        const latest = await change({ data: { action: "sync", requestId: crypto.randomUUID() } });
        qc.setQueryData(key, latest);
        const done = kind === "begin_boost" ? latest.account.boosts > (before?.boosts ?? 0) : latest.account.ad_tasks_done > (before?.ad_tasks_done ?? 0);
        if (done) { notify(kind === "begin_boost" ? t("Speed boosted! +{v0} TH/s", "Hız artırıldı! +{v0} TH/s", { v0: BOOST }) : t("Task complete: +{v0} COIN", "Görev tamamlandı: +{v0} COIN", { v0: AD_TASK_REWARD })); return; }
        await new Promise((resolve) => setTimeout(resolve, 1500));
      }
      notify(t("Ad confirmation is pending. Your reward will appear once it is verified.", "Reklam onayı bekleniyor. Doğrulanınca ödülünüz görünecek."));
    } catch { notify(t("Could not check your reward. Refresh in a moment.", "Ödül kontrol edilemedi. Biraz sonra yenileyin.")); }
    finally { setAdBusy(false); }
  };
  const account = q.data?.account;
  const state: State = account ? {
    balance: account.balance, since: account.since, sessions: account.sessions, boosts: account.boosts,
    lastDaily: account.last_daily, adTasksDay: account.ad_tasks_day, adTasksDone: account.ad_tasks_done,
    withdrawals: (q.data?.withdrawals ?? []).map((w) => ({ amount: w.amount, address: w.address, date: new Date(w.created_at).getTime(), status: w.status })),
  } : initial;
  const active = account?.active ?? 0;
  const balance = account?.balance ?? 0;
  const speed = account?.speed ?? 0;
  const locked = !account || pending || adBusy;
  return <div className="min-h-screen bg-background text-foreground">
    <div className="mx-auto max-w-md px-4 pb-28 pt-6">
      <div className="mb-4 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <h1 className="truncate font-bold text-primary">NeonMine</h1>
        <div className="flex shrink-0 items-center gap-2">
          {session ? <Button variant="ghost" size="sm" onClick={() => { void supabase.auth.signOut(); }}>{t("Sign Out", "Çıkış Yap")}</Button> : <Button asChild size="sm"><Link to="/auth">{t("Sign In", "Giriş Yap")}</Link></Button>}
          <LanguageToggle />
        </div>
      </div>
      <header className="mb-6 rounded-3xl border border-border bg-card p-5 text-center">
        <p className="text-xs uppercase tracking-[0.25em] text-muted-foreground">{t("Total Balance", "Toplam Bakiye")}</p>
        <p aria-label={t("COIN balance", "COIN bakiyesi")} className="mt-2 break-words font-mono text-3xl font-bold tabular-nums text-primary text-glow sm:text-4xl">{balance.toFixed(8)} <span className="text-lg text-accent">COIN</span></p>
        <p className="mt-2 text-sm text-muted-foreground">{t("Active Speed", "Aktif Hız")}: <span className="font-semibold text-accent">{speed.toFixed(1)} TH/s</span></p>
        <p className="mt-1 text-xs text-muted-foreground">{t("Active Mining", "Aktif Kazım")}: <span className="font-semibold text-primary">{active}/{MINING_UNITS}</span> {t("units", "birim")}</p>
      </header>
      {!ready || (session && q.isLoading) ? <p role="status" className="mb-4 text-sm text-muted-foreground">{t("Loading your account…", "Hesabınız yükleniyor…")}</p> : !session ? <p className="mb-4 text-sm text-accent">{t("Sign in to start mining.", "Kazıma devam etmek için giriş yapın.")}</p> : null}
      {q.error && <div role="alert" className="mb-4 text-sm text-destructive">{t("Your account could not load.", "Hesabınız yüklenemedi.")} <Button variant="link" onClick={() => { void q.refetch(); }}>{t("Try Again", "Tekrar Dene")}</Button></div>}
      <fieldset disabled={locked} className="min-w-0 space-y-4">
        {tab === "kazim" && <MiningTab state={state} now={now} active={active}
          onStart={() => { void act({ action: "start" }); }} onStartAll={() => { void act({ action: "start_all" }); }} onBoost={() => { void watchAd("begin_boost"); }} />}
        {tab === "gorevler" && <TasksTab state={state} watchAd={() => { void watchAd("begin_ad"); }}
          claimDaily={() => { void act({ action: "daily" }).then((done) => { if (done) notify(t("Daily reward claimed: +{v0} COIN", "Günlük ödül alındı: +{v0} COIN", { v0: DAILY_REWARD })); }); }} notify={notify} />}
        {tab === "cuzdan" && <WalletTab balance={balance} withdrawals={state.withdrawals} onWithdraw={async (amount, address) => {
          const result = await act({ action: "withdraw", amount, address });
          if (result) notify(t("Withdrawal request received and sent for review.", "Çekim talebiniz alındı. İncelemeye gönderildi."));
        }} notify={notify} />}
      </fieldset>
      {tab === "gorevler" && session && account && <div className="mt-6"><ActivityReview reviews={q.data?.reviews ?? []} /></div>}
    </div>
    <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card/95 backdrop-blur">
      <div className="mx-auto grid max-w-md grid-cols-3">
        {([["kazim", t("Mining", "Kazım"), "⛏"], ["gorevler", t("Tasks", "Görevler"), "✓"], ["cuzdan", t("Wallet", "Cüzdan"), "◈"]] as const).map(([id, label, icon]) => <Link key={id} to="/" search={id === "kazim" ? {} : { tab: id }} className={`flex flex-col items-center gap-1 py-3 text-xs font-medium transition-colors ${tab === id ? "text-primary" : "text-muted-foreground"}`}><span className="text-lg leading-none">{icon}</span>{label}</Link>)}
      </div>
    </nav>
    {toast && <div className="fixed inset-x-4 top-4 z-[60] mx-auto max-w-md rounded-2xl border border-primary bg-card px-4 py-3 text-center text-sm font-medium text-primary glow-primary" role="status">{toast}</div>}
  </div>;
}

function MiningTab({ state, now, active, onStart, onStartAll, onBoost }: {
  state: State; now: number; active: number;
  onStart: () => void; onStartAll: () => void; onBoost: () => void;
}) {
  const { t } = useLanguage();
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
          <h2 className="font-bold text-accent">{t("24-Hour Mining", "24 Saatlik Kazım")}</h2>
          <span className="font-mono text-xs text-muted-foreground">{active}/{MINING_UNITS} {t("active", "aktif")}</span>
        </div>

        {active > 0 && (
          <div className="mb-4 rounded-2xl border border-primary/50 bg-primary/5 p-4 text-center">
            <p className="text-xs uppercase tracking-widest text-muted-foreground">{t("Next Ends In", "Sonraki Bitiş")}</p>
            <p className="mt-1 font-mono text-3xl font-bold tabular-nums text-primary">{fmtTime(nextEnd - now)}</p>
            <p className="mt-1 text-xs text-muted-foreground">{t("Mining active — your balance grows every second", "Kazım aktif — bakiyeniz her saniye artıyor")}</p>
          </div>
        )}

        <div className="mt-4 space-y-2">
          <Button onClick={onStart} disabled={full}
            className="h-auto w-full whitespace-normal rounded-3xl bg-primary py-5 text-lg font-extrabold tracking-wide text-primary-foreground glow-primary transition-transform active:scale-95 disabled:bg-secondary disabled:text-muted-foreground disabled:shadow-none">
            {full ? t("ALL UNITS ACTIVE", "TÜM BİRİMLER AKTİF") : t("START MINING (24 Hours)", "KAZIMI BAŞLAT (24 Saat)")}
          </Button>
          <Button onClick={onStartAll} disabled={full}
            className="h-auto w-full whitespace-normal rounded-2xl border border-accent bg-accent/10 py-3 font-bold text-accent transition-transform active:scale-95 disabled:border-border disabled:bg-secondary disabled:text-muted-foreground">
            ⚡ {t("Start All ({v0} Units)", "Tümünü Başlat ({v0} Birim)", { v0: MINING_UNITS })}
          </Button>
        </div>
      </div>

      <div className="rounded-3xl border border-border bg-card p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-bold text-accent">⚡ {t("Speed Boost", "Hız Artır (Boost)")}</h2>
          <span className="text-xs text-muted-foreground">{t("Active boosts", "Aktif boost")}: {state.boosts}</span>
        </div>
        <p className="mb-4 text-sm text-muted-foreground">{t("Watch a short ad to boost your mining speed for this session.", "Kısa bir reklam izleyerek bu oturum boyunca kazım hızını artır.")}</p>
        <Button onClick={onBoost}
          className="h-auto w-full whitespace-normal rounded-2xl border border-accent bg-accent/10 py-3 font-bold text-accent transition-transform active:scale-95">
          ▶ {t("Watch Ad (+{v0} TH/s Speed)", "Reklam İzle (+{v0} TH/s Hız Kazan)", { v0: BOOST })}
        </Button>
      </div>
    </section>
  );
}

function TasksTab({ state, watchAd, claimDaily, notify }: {
  state: State; watchAd: () => void;
  claimDaily: () => void; notify: (m: string) => void;
}) {
  const { t } = useLanguage();
  const d = today();
  const dailyDone = state.lastDaily === d;
  const adsDone = state.adTasksDay === d ? state.adTasksDone : 0;
  const invite = "https://neonmine.app/davet/NM7X42";

  return (
    <section className="space-y-4">
      <h2 className="text-lg font-bold">{t("Tasks", "Görevler")}</h2>
      <TaskCard title={t("Daily Login Reward", "Günlük Giriş Ödülü")} desc={t("Sign in every day to earn +{v0} COIN.", "Her gün giriş yap, +{v0} COIN kazan.", { v0: DAILY_REWARD })}
        action={dailyDone ? t("Claimed ✓", "Alındı ✓") : t("Claim Reward", "Ödülü Al")} disabled={dailyDone}
        onClick={claimDaily} />

      <div className="rounded-3xl border border-border bg-card p-5">
        <h3 className="font-bold">{t("Invite a Friend", "Arkadaşını Davet Et")}</h3>
        <p className="mt-1 text-sm text-muted-foreground">{t("Get a 10% mining bonus for every friend you invite.", "Davet ettiğin her arkadaş için %10 kazım bonusu.")}</p>
        <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] gap-2">
          <input readOnly value={invite} aria-label={t("Invite link", "Davet linki")}
            className="min-w-0 rounded-xl border border-input bg-secondary px-3 py-2 font-mono text-xs" />
          <Button onClick={() => { void navigator.clipboard?.writeText(invite); notify(t("Invite link copied!", "Davet linki kopyalandı!")); }}
            className="shrink-0 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground">{t("Copy", "Kopyala")}</Button>
        </div>
      </div>

      <TaskCard title={t("Watch Extra Ads ({v0}/{v1})", "Ekstra Reklam İzle ({v0}/{v1})", { v0: adsDone, v1: AD_TASKS })} desc={t("+{v0} COIN per ad. {v1} per day.", "Her reklam için +{v0} COIN. Günlük {v1} hak.", { v0: AD_TASK_REWARD, v1: AD_TASKS })}
        action={adsDone >= AD_TASKS ? t("Completed ✓", "Tamamlandı ✓") : t("▶ Watch Ad", "▶ İzle")} disabled={adsDone >= AD_TASKS} gold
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
  const { t } = useLanguage();
  const [address, setAddress] = useState("");
  const [amount, setAmount] = useState("");
  const usd = balance * COIN_USD;
  const pct = Math.min(100, (balance / MIN_WITHDRAW) * 100);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const a = Number(amount);
    if (WALLET_PAUSED) return;
    if (address.trim().length < 10) return notify(t("Enter a valid wallet address.", "Geçerli bir cüzdan adresi girin."));
    if (!(a >= MIN_WITHDRAW)) return notify(t("Minimum withdrawal is {v0} COIN.", "Minimum çekim {v0} COIN.", { v0: MIN_WITHDRAW }));
    if (a > balance) return notify(t("Insufficient balance.", "Yetersiz bakiye."));
    onWithdraw(a, address.trim());
    setAmount(""); setAddress("");
  };

  return (
    <section className="space-y-4">
      <h2 className="text-lg font-bold">{t("Wallet", "Cüzdan")}</h2>
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-3xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">{t("USD Value", "USD Karşılığı")}</p>
          <p className="mt-1 font-mono text-xl font-bold text-primary">${usd.toFixed(4)}</p>
        </div>
        <div className="rounded-3xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">{t("TRY Value", "TL Karşılığı")}</p>
          <p className="mt-1 font-mono text-xl font-bold text-accent">₺{(usd * USD_TRY).toFixed(3)}</p>
        </div>
      </div>

      <div className="rounded-3xl border border-border bg-card p-5">
        <div className="flex justify-between text-sm">
          <span>{t("Minimum withdrawal", "Minimum çekim limiti")}</span>
          <span className="font-mono text-accent">{balance.toFixed(5)} / {MIN_WITHDRAW}</span>
        </div>
        <div className="mt-3 h-3 overflow-hidden rounded-full bg-secondary">
          <div className="h-full rounded-full bg-primary glow-primary" style={{ width: `${pct}%` }} />
        </div>
        <p className="mt-2 text-xs text-muted-foreground">{t("{v0}% complete", "%{v0} tamamlandı", { v0: pct.toFixed(1) })}</p>
      </div>

      {WALLET_PAUSED && <p role="status" className="rounded-3xl border border-accent bg-accent/10 p-4 text-sm font-medium text-accent">{t("The wallet is temporarily paused. Withdrawal requests are not accepted right now.", "Cüzdan geçici olarak duraklatıldı. Şu anda çekim talebi alınmıyor.")}</p>}
      <form onSubmit={submit} className="space-y-3 rounded-3xl border border-border bg-card p-5">
        <fieldset disabled={WALLET_PAUSED} className="min-w-0 space-y-3">
        <h3 className="font-bold">{t("Create Withdrawal Request", "Çekim Talebi Oluştur")}</h3>
        <label className="block text-sm">{t("Wallet Address", "Cüzdan Adresi")}
          <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="0x..."
            className="mt-1 w-full rounded-xl border border-input bg-secondary px-3 py-2 font-mono text-sm outline-hidden focus:border-primary" />
        </label>
        <label className="block text-sm">{t("Amount (COIN)", "Miktar (COIN)")}
          <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder={String(MIN_WITHDRAW)}
            className="mt-1 w-full rounded-xl border border-input bg-secondary px-3 py-2 font-mono text-sm outline-hidden focus:border-primary" />
        </label>
        <Button type="submit" disabled={balance < MIN_WITHDRAW}
          className="h-auto w-full whitespace-normal rounded-2xl bg-primary py-3 font-bold text-primary-foreground disabled:bg-secondary disabled:text-muted-foreground">
          {t("Create Withdrawal Request", "Çekim Talebi Oluştur")}
        </Button>
        </fieldset>
      </form>

      {withdrawals.length > 0 && (
        <div className="rounded-3xl border border-border bg-card p-5">
          <h3 className="mb-2 font-bold">{t("Requests", "Talepler")}</h3>
          {withdrawals.map((w) => (
            <div key={w.date} className="flex justify-between border-t border-border py-2 text-sm">
              <span className="font-mono">{w.amount} COIN</span><span className="text-accent">{w.status === "paid" ? t("Paid", "Ödendi") : t("Pending", "Beklemede")}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
