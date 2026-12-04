import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { TELEGRAM_BOT } from "./telegram";

export const getTelegramReferrals = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const [identity, invites] = await Promise.all([
      context.supabase.from("telegram_identities").select("telegram_id,username").eq("user_id", context.userId).maybeSingle(),
      context.supabase.from("telegram_referrals").select("invitee_id,username,joined_at,bonus_earned,bonus_paid").order("joined_at", { ascending: false }),
    ]);
    if (identity.error || invites.error) throw new Error("Telegram account could not load");
    return { identity: identity.data, invites: invites.data };
  });

export const createTelegramLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const code = crypto.randomUUID();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("telegram_link_codes").insert({ code, user_id: context.userId });
    if (error) throw new Error("Telegram connection failed");
    return { url: `https://t.me/${TELEGRAM_BOT}?start=link_${code}` };
  });