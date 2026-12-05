import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, ExternalLink, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAccountAuth } from "@/lib/auth-context";
import { useLanguage } from "@/lib/language";
import { getTelegramReferrals, createTelegramLink } from "@/lib/telegram.functions";
import { TELEGRAM_CHANNEL, telegramInviteLink } from "@/lib/telegram";

export function TelegramInvites({ notify }: { notify: (message: string) => void }) {
  const { session } = useAccountAuth();
  const { t, locale } = useLanguage();
  const load = useServerFn(getTelegramReferrals);
  const connect = useServerFn(createTelegramLink);
  const [busy, setBusy] = useState(false);
  const [connectUrl, setConnectUrl] = useState<string | null>(null);
  const q = useQuery({ queryKey: ["account", session?.user.id, "telegram"], enabled: !!session,
    queryFn: () => load(), refetchInterval: 5000, retry: false });
  const link = q.data?.identity ? telegramInviteLink(q.data.identity.telegram_id) : null;
  const invites = q.data?.invites ?? [];
  return <>
    <div className="rounded-lg border border-border bg-card p-5">
      <h3 className="font-bold">{t("Invite a Friend", "Arkadaşını Davet Et")}</h3>
      <p className="mt-1 text-sm text-muted-foreground">{t("Get a 10% mining bonus for every friend you invite.", "Davet ettiğin her arkadaş için %10 kazım bonusu.")}</p>
      {q.isLoading ? <p role="status" className="mt-3 text-sm">{t("Loading…", "Yükleniyor…")}</p> : q.error ?
        <Button variant="link" onClick={() => { void q.refetch(); }}>{t("Try Again", "Tekrar Dene")}</Button> : link ?
        <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] gap-2">
          <input readOnly dir="ltr" value={link} aria-label={t("Invite link", "Davet linki")} className="min-w-0 rounded-md border border-input bg-secondary px-3 py-2 font-mono text-xs" />
          <Button size="icon" aria-label={t("Copy", "Kopyala")} title={t("Copy", "Kopyala")} onClick={async () => {
            try { await navigator.clipboard.writeText(link); notify(t("Invite link copied!", "Davet linki kopyalandı!")); }
            catch { notify(t("Copy failed. Please try again.", "Kopyalanamadı. Lütfen tekrar deneyin.")); }
          }}><Copy size={16} /></Button>
        </div> : connectUrl ? <Button asChild className="mt-3 w-full"><a href={connectUrl} target="_blank" rel="noopener noreferrer"><ExternalLink />{t("Connect Telegram", "Telegram'ı Bağla")}</a></Button> :
        <Button className="mt-3 w-full" disabled={busy || !session} onClick={async () => {
          setBusy(true);
          try { const r = await connect(); setConnectUrl(r.url); }
          catch { notify(t("Telegram connection failed. Try again.", "Telegram bağlanamadı. Tekrar deneyin.")); }
          finally { setBusy(false); }
        }}><ExternalLink />{t("Connect Telegram", "Telegram'ı Bağla")}</Button>}
      <Button asChild className="mt-3 w-full"><a href={TELEGRAM_CHANNEL} target="_blank" rel="noopener noreferrer"><ExternalLink />{t("Open Telegram", "Telegram'ı Aç")}</a></Button>
    </div>
    <section className="border-t border-border pt-4">
      <h3 className="flex items-center gap-2 font-bold"><Users size={18} />{t("My Invited Friends", "Davet Edilen Arkadaşlarım")} <span className="text-primary">({invites.length})</span></h3>
      <p className="mt-2 text-sm text-muted-foreground">{t("Mining bonus earned", "Kazanılan kazım bonusu")}: <span className="font-mono text-accent">{invites.reduce((sum, i) => sum + Number(i.bonus_earned), 0).toFixed(8)} COIN</span></p>
      {!q.isLoading && !q.error && invites.length === 0 && <p className="mt-3 text-sm text-muted-foreground">{t("No invited friends yet.", "Henüz davet edilen arkadaş yok.")}</p>}
      <ul className="mt-3 divide-y divide-border">{invites.map((i) => <li key={i.invitee_id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 py-3 text-sm">
        <div className="min-w-0"><p className="break-words font-medium" dir="auto">{i.username ? `@${i.username}` : `${t("Telegram ID", "Telegram ID")}: ${i.invitee_id}`}</p><p className="mt-1 text-xs text-muted-foreground">{new Date(i.joined_at).toLocaleString(locale)}</p></div>
        <div className="text-end"><p className="font-mono text-primary">+{Number(i.bonus_earned).toFixed(8)}</p><p className="text-xs text-muted-foreground">10% · COIN</p></div>
      </li>)}</ul>
    </section>
  </>;
}