import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { BASE_SPEED, BOOST, COIN_PER_TH_SEC, MINING_UNITS, SESSION_MS } from "./mining";
import { DAILY_REWARD, AD_TASK_REWARD } from "./rewards";
import { MIN_WITHDRAW, WALLET_PAUSED } from "./withdrawal";
import { accountActionSchema, accountSchema, AD_TASKS } from "./account-schema";
import { z } from "zod";

export const changeAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => accountActionSchema.parse(input))
  .handler(async ({ data, context }) => {
    if (data.action === "withdraw" && WALLET_PAUSED) throw new Error("Wallet is paused.");
    if ((data.action === "begin_ad" || data.action === "begin_boost") && !process.env["MONETAG_POSTBACK_SECRET"]) {
      throw new Error("ad_not_configured");
    }
    // The user ID and every earning rule come from trusted code, never submitted account state.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: account, error } = await supabaseAdmin.rpc("mining_account_action", {
      p_user: context.userId, p_action: data.action, p_request: data.requestId,
      p_units: MINING_UNITS, p_session_ms: SESSION_MS, p_base: BASE_SPEED,
      p_boost: BOOST, p_rate: COIN_PER_TH_SEC, p_daily: DAILY_REWARD,
      p_ad_reward: AD_TASK_REWARD, p_ad_limit: AD_TASKS, p_min_withdraw: MIN_WITHDRAW,
      ...(data.amount === undefined ? {} : { p_amount: data.amount }),
      ...(data.address === undefined ? {} : { p_address: data.address }),
      ...(data.ticket === undefined ? {} : { p_ticket: data.ticket }),
    });
    if (error) {
      console.error("Account action failed", { action: data.action, code: error.code, message: error.message });
      const known: Record<string, string> = {
        "Ad already pending": "ad_pending", "Start mining first": "mining_required",
        "Daily ad limit reached": "ad_limit", "Daily reward already claimed": "daily_claimed",
        "All units are active": "units_active",
      };
      throw new Error(known[error.message] ?? "account_action_failed");
    }
    const withdrawals = await context.supabase.from("withdrawal_requests").select("amount,address,created_at,status,id").eq("user_id", context.userId).order("created_at", { ascending: false });
    if (withdrawals.error) throw new Error("Hesap bilgileri yüklenemedi.");
    return { account: accountSchema.parse(account), withdrawals: withdrawals.data };
  });

export const getAdminData = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const role = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (role.error || !role.data) return { isAdmin: false as const };
    const [profiles, requests] = await Promise.all([
      context.supabase.from("profiles").select("id,email,display_name,created_at").order("created_at", { ascending: false }),
      context.supabase.from("withdrawal_requests").select("*").order("created_at", { ascending: false }),
    ]);
    if (profiles.error || requests.error) throw new Error("Veriler yüklenemedi.");
    return { isAdmin: true as const, profiles: profiles.data, requests: requests.data };
  });

export const payWithdrawal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.uuid() }).strict().parse(input))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.rpc("mark_withdrawal_paid", { p_id: data.id });
    if (error) throw new Error("Bu talebi ödendi olarak işaretleme yetkiniz yok veya talep artık beklemiyor.");
    return { ok: true };
  });