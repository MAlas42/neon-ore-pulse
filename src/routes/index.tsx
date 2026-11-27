import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { MIN_WITHDRAW } from "@/lib/withdrawal";
import { supabase } from "@/integrations/supabase/client";
import { AD_TASK_REWARD, DAILY_REWARD } from "@/lib/rewards";
import { BASE_SPEED, BOOST, COIN_PER_TH_SEC, MINING_UNITS, SESSION_MS } from "@/lib/mining";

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
const AD_TASKS = 3;
const KEY = "neonmine-state-v1";

type State = {
  balance: number; // committed up to `since`
  since: number; // ms timestamp of last commit
  sessions: number[]; // end timestamps of active 24h mining units
  boosts: number;
  lastDaily: string | null;
  adTasksDay: string | null;
  adTasksDone: number;
  withdrawals: { amount: number; address: string; date: number }[];
};

const initial: State = {
  balance: 0, since: 0, sessions: [], boosts: 0,
  lastDaily: null, adTasksDay: null, adTasksDone: 0, withdrawals: [],
};

type Stored = Partial<State> & { sessionEnd?: number | null };

const today = () => new Date().toISOString().slice(0, 10);
const activeCount = (s: State, now: number) => s.sessions.filter((e) => e > now).length;
const speedOf = (s: State, now: number) => activeCount(s, now) * BASE_SPEED + s.boosts * BOOST;

function liveBalance(s: State, now: number) {
  const upcoming = s.sessions.filter((e) => e > s.since);
  if (!upcoming.length) return s.balance;
  const end = Math.min(now, Math.min(...upcoming));
  return s.balance + Math.max(0, end - s.since) / 1000 * speedOf(s, s.since) * COIN_PER_TH_SEC;
}

// Commit earnings so far and drop units whose 24 hours are over.
function commit(s: State, now: number): State {
  const balance = liveBalance(s, now);
  const sessions = s.sessions.filter((e) => e > now);
  return { ...s, balance, since: now, sessions, boosts: sessions.length ? s.boosts : 0 };
}

function fmtTime(ms: number) {
  const t = Math.max(0, Math.floor(ms / 1000));
  const h = String(Math.floor(t / 3600)).padStart(2, "0");
  const m = String(Math.floor((t % 3600) / 60)).padStart(2, "0");
  const sec = String(t % 60).padStart(2, "0");
  return `${h}:${m}:${sec}`;
}

function fmtShort(ms: number) {
  const t = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(t / 3600)}sa ${String(Math.floor((t % 3600) / 60)).padStart(2, "0")}dk`;
}

function Index() {
  const { tab = "kazim" } = Route.useSearch();
  const [state, setState] = useState<State>(initial);
  const [loaded, setLoaded] = useState(false);
  const [now, setNow] = useState(0);
  const [ad, setAd] = useState<null | { left: number; onDone: () => void }>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const { sessionEnd, ...rest } = JSON.parse(raw) as Stored;
        const t = Date.now();
        const sessions = Array.isArray(rest.sessions)
          ? rest.sessions.filter((e) => typeof e === "number")
          : typeof sessionEnd === "number" && sessionEnd > t ? [sessionEnd] : [];
        setState(commit({ ...initial, ...rest, sessions }, t));
      }
    } catch { /* ignore */ }
    setNow(Date.now());
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (loaded) localStorage.setItem(KEY, JSON.stringify(state));
  }, [state, loaded]);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!state.sessions.length) return;
    if (now >= Math.min(...state.sessions)) setState((s) => commit(s, Date.now()));
  }, [now, state.sessions]);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3000);
  }, []);

  useEffect(() => {
    if (!ad) return;
    if (ad.left <= 0) { ad.onDone(); setAd(null); return; }
    const id = setTimeout(() => setAd((a) => (a ? { ...a, left: a.left - 1 } : a)), 1000);
    return () => clearTimeout(id);
  }, [ad]);

  const watchAd = (onDone: () => void) => setAd({ left: 5, onDone });

  const active = activeCount(state, now);
  const mining = active > 0;
  const balance = loaded ? liveBalance(state, now) : 0;
  const speed = mining ? speedOf(state, now) : 0;

  const startMining = () => {
    const t = Date.now();
    const running = activeCount(state, t);
    if (running >= MINING_UNITS) { notify(`Tüm ${MINING_UNITS} kazım birimi zaten aktif.`); return; }
    setState((s) => { const c = commit(s, t); return { ...c, sessions: [...c.sessions, t + SESSION_MS] }; });
    notify(`Kazım birimi başladı! ${running + 1}/${MINING_UNITS} birim aktif.`);
  };

  const startAll = () => {
    const t = Date.now();
    const running = activeCount(state, t);
    if (running >= MINING_UNITS) { notify(`Tüm ${MINING_UNITS} kazım birimi zaten aktif.`); return; }
    const add = MINING_UNITS - running;
    setState((s) => {
      const c = commit(s, t);
      const free = Math.max(0, MINING_UNITS - c.sessions.length);
      return { ...c, sessions: [...c.sessions, ...Array.from({ length: free }, () => t + SESSION_MS)] };
    });
    notify(`${add} kazım birimi daha başladı! ${MINING_UNITS}/${MINING_UNITS} birim aktif.`);
  };

  const boost = () => {
    if (!mining) { notify("Önce kazımı başlatın."); return; }
    watchAd(() => {
      setState((s) => ({ ...commit(s, Date.now()), boosts: s.boosts + 1 }));
      notify(`Hız artırıldı! +${BOOST} TH/s`);
    });
  };

  const addReward = (amount: number, patch: Partial<State>, msg: string) => {
    setState((s) => { const c = commit(s, Date.now()); return { ...c, ...patch, balance: c.balance + amount }; });
    notify(msg);
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-md px-4 pb-28 pt-6">
        <header className="mb-6 rounded-3xl border border-border bg-card p-5 text-center">
          <p className="text-xs uppercase tracking-[0.25em] text-muted-foreground">Toplam Bakiye</p>
          <p className="mt-2 font-mono text-3xl font-bold tabular-nums text-primary text-glow sm:text-4xl">
            {balance.toFixed(8)} <span className="text-lg text-accent">COIN</span>
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            Aktif Hız: <span className="font-semibold text-accent">{speed.toFixed(1)} TH/s</span>
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Aktif Kazım: <span className="font-semibold text-primary">{active}/{MINING_UNITS}</span> birim
          </p>
        </header>

        {tab === "kazim" && (
          <MiningTab state={state} now={now} active={active}
            onStart={startMining} onStartAll={startAll} onBoost={boost} />
        )}
        {tab === "gorevler" && (
          <TasksTab state={state} watchAd={watchAd} addReward={addReward} notify={notify} />
        )}
        {tab === "cuzdan" && (
          <WalletTab balance={balance} withdrawals={state.withdrawals}
            onWithdraw={async (amount, address) => {
              const { data: u } = await supabase.auth.getUser();
              if (!u.user) { notify("Çekim talebi için önce giriş yapın."); window.location.assign("/auth"); return; }
              const { error } = await supabase.from("withdrawal_requests").insert({ amount, address, user_id: u.user.id });
              if (error) { notify("Talep gönderilemedi, tekrar deneyin."); return; }
              setState((s) => { const c = commit(s, Date.now()); return { ...c, balance: c.balance - amount, withdrawals: [{ amount, address, date: Date.now() }, ...c.withdrawals] }; });
              notify("Çekim talebiniz alındı. İncelemeye gönderildi.");
            }} notify={notify} />
        )}
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card/95 backdrop-blur">
        <div className="mx-auto grid max-w-md grid-cols-3">
          {([["kazim", "Kazım", "⛏"], ["gorevler", "Görevler", "✓"], ["cuzdan", "Cüzdan", "◈"]] as const).map(([id, label, icon]) => (
            <Link key={id} to="/" search={id === "kazim" ? {} : { tab: id }}
              className={`flex flex-col items-center gap-1 py-3 text-xs font-medium transition-colors ${tab === id ? "text-primary" : "text-muted-foreground"}`}>
              <span className="text-lg leading-none">{icon}</span>{label}
            </Link>
          ))}
        </div>
      </nav>

      {ad && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/90 p-6 backdrop-blur" role="dialog" aria-label="Reklam">
          <div className="w-full max-w-sm rounded-3xl border border-accent bg-card p-6 text-center glow-accent">
            <p className="text-xs uppercase tracking-widest text-muted-foreground">Sponsorlu</p>
            <div className="my-5 flex h-40 items-center justify-center rounded-2xl bg-secondary">
              <div>
                <p className="text-2xl font-bold text-accent">CryptoMax Pro</p>
                <p className="mt-1 text-sm text-muted-foreground">Geleceğin borsası. Şimdi keşfet!</p>
              </div>
            </div>
            <p className="text-sm text-muted-foreground">Reklam bitimine</p>
            <p className="font-mono text-4xl font-bold text-primary">{ad.left}</p>
            <div className="mt-4 h-2 overflow-hidden rounded-full bg-secondary">
              <div className="h-full bg-primary transition-all duration-1000" style={{ width: `${((5 - ad.left) / 5) * 100}%` }} />
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed inset-x-4 top-4 z-[60] mx-auto max-w-md rounded-2xl border border-primary bg-card px-4 py-3 text-center text-sm font-medium text-primary glow-primary" role="status">
          {toast}
        </div>
      )}
    </div>
  );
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

        <div className="grid grid-cols-5 gap-2">
          {Array.from({ length: MINING_UNITS }, (_, i) => {
            const end = state.sessions[i];
            const on = !!end && end > now;
            return (
              <div key={i} aria-label={`Kazım birimi ${i + 1}: ${on ? "aktif" : "boşta"}`}
                className={`rounded-xl border p-1.5 text-center ${on ? "border-primary/60 bg-primary/10" : "border-border bg-secondary/40"}`}>
                <p className="font-mono text-[10px] text-muted-foreground">#{String(i + 1).padStart(2, "0")}</p>
                <p className={`font-mono text-[10px] font-bold tabular-nums ${on ? "text-primary" : "text-muted-foreground"}`}>
                  {on ? fmtShort(end - now) : "Boşta"}
                </p>
              </div>
            );
          })}
        </div>

        <div className="mt-4 space-y-2">
          <button onClick={onStart} disabled={full}
            className="w-full rounded-3xl bg-primary py-5 text-lg font-extrabold tracking-wide text-primary-foreground glow-primary transition-transform active:scale-95 disabled:bg-secondary disabled:text-muted-foreground disabled:shadow-none">
            {full ? "TÜM BİRİMLER AKTİF" : "KAZIMI BAŞLAT (24 Saat)"}
          </button>
          <button onClick={onStartAll} disabled={full}
            className="w-full rounded-2xl border border-accent bg-accent/10 py-3 font-bold text-accent transition-transform active:scale-95 disabled:border-border disabled:bg-secondary disabled:text-muted-foreground">
            ⚡ Tümünü Başlat ({MINING_UNITS} Birim)
          </button>
        </div>
      </div>

      <div className="rounded-3xl border border-border bg-card p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-bold text-accent">⚡ Hız Artır (Boost)</h2>
          <span className="text-xs text-muted-foreground">Aktif boost: {state.boosts}</span>
        </div>
        <p className="mb-4 text-sm text-muted-foreground">Kısa bir reklam izleyerek bu oturum boyunca kazım hızını artır.</p>
        <button onClick={onBoost}
          className="w-full rounded-2xl border border-accent bg-accent/10 py-3 font-bold text-accent transition-transform active:scale-95">
          ▶ Reklam İzle (+5 TH/s Hız Kazan)
        </button>
      </div>
    </section>
  );
}

function TasksTab({ state, watchAd, addReward, notify }: {
  state: State; watchAd: (f: () => void) => void;
  addReward: (a: number, p: Partial<State>, m: string) => void; notify: (m: string) => void;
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
        onClick={() => addReward(DAILY_REWARD, { lastDaily: d }, `Günlük ödül alındı: +${DAILY_REWARD} COIN`)} />

      <div className="rounded-3xl border border-border bg-card p-5">
        <h3 className="font-bold">Arkadaşını Davet Et</h3>
        <p className="mt-1 text-sm text-muted-foreground">Davet ettiğin her arkadaş için %10 kazım bonusu.</p>
        <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] gap-2">
          <input readOnly value={invite} aria-label="Davet linki"
            className="min-w-0 rounded-xl border border-input bg-secondary px-3 py-2 font-mono text-xs" />
          <button onClick={() => { void navigator.clipboard?.writeText(invite); notify("Davet linki kopyalandı!"); }}
            className="shrink-0 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground">Kopyala</button>
        </div>
      </div>

      <TaskCard title={`Ekstra Reklam İzle (${adsDone}/${AD_TASKS})`} desc={`Her reklam için +${AD_TASK_REWARD} COIN. Günlük ${AD_TASKS} hak.`}
        action={adsDone >= AD_TASKS ? "Tamamlandı ✓" : "▶ İzle"} disabled={adsDone >= AD_TASKS} gold
        onClick={() => watchAd(() => addReward(AD_TASK_REWARD, { adTasksDay: d, adTasksDone: adsDone + 1 }, `Görev tamamlandı: +${AD_TASK_REWARD} COIN`))} />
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
      <button onClick={onClick} disabled={disabled}
        className={`shrink-0 rounded-xl px-4 py-2 text-sm font-bold disabled:bg-secondary disabled:text-muted-foreground ${gold ? "bg-accent text-accent-foreground" : "bg-primary text-primary-foreground"}`}>
        {action}
      </button>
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
        <button type="submit" disabled={balance < MIN_WITHDRAW}
          className="w-full rounded-2xl bg-primary py-3 font-bold text-primary-foreground disabled:bg-secondary disabled:text-muted-foreground">
          Çekim Talebi Oluştur
        </button>
      </form>

      {withdrawals.length > 0 && (
        <div className="rounded-3xl border border-border bg-card p-5">
          <h3 className="mb-2 font-bold">Talepler</h3>
          {withdrawals.map((w) => (
            <div key={w.date} className="flex justify-between border-t border-border py-2 text-sm">
              <span className="font-mono">{w.amount} COIN</span><span className="text-accent">Beklemede</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
