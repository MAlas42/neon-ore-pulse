import { createFileRoute } from "@tanstack/react-router";
import { timingSafeEqual } from "crypto";
import { z } from "zod";
import { BASE_SPEED, BOOST, COIN_PER_TH_SEC, MINING_UNITS, SESSION_MS } from "@/lib/mining";
import { AD_TASK_REWARD, DAILY_REWARD } from "@/lib/rewards";
import { MIN_WITHDRAW } from "@/lib/withdrawal";
import { AD_TASKS } from "@/lib/account-schema";
import { MONETAG_ZONE } from "@/lib/monetag";

const postbackSchema = z.object({
  secret: z.string().min(1).max(200),
  ymid: z.uuid(),
  reward_event_type: z.string().max(20),
  zone_id: z.string().max(20),
});

// Monetag's server confirms the ad; rewards are granted only here, never from a browser request.
export const Route = createFileRoute("/api/public/monetag-postback")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const parsed = postbackSchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
        const expected = process.env["MONETAG_POSTBACK_SECRET"];
        if (!parsed.success || !expected) return new Response("Bad request", { status: 400 });
        const given = Buffer.from(parsed.data.secret), want = Buffer.from(expected);
        if (given.length !== want.length || !timingSafeEqual(given, want)) return new Response("Unauthorized", { status: 401 });
        if (parsed.data.reward_event_type !== "valued" || parsed.data.zone_id !== MONETAG_ZONE) return new Response("ignored");
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const owner = await supabaseAdmin.from("mining_accounts").select("user_id").eq("ad_id", parsed.data.ymid).maybeSingle();
        if (owner.error) return new Response("Retry", { status: 500 });
        if (!owner.data) return new Response("ignored");
        const { error } = await supabaseAdmin.rpc("mining_account_action", {
          p_user: owner.data.user_id, p_action: "finish_ad", p_request: parsed.data.ymid, p_ticket: parsed.data.ymid,
          p_units: MINING_UNITS, p_session_ms: SESSION_MS, p_base: BASE_SPEED, p_boost: BOOST, p_rate: COIN_PER_TH_SEC,
          p_daily: DAILY_REWARD, p_ad_reward: AD_TASK_REWARD, p_ad_limit: AD_TASKS, p_min_withdraw: MIN_WITHDRAW,
        });
        if (error) {
          console.error("Monetag settlement failed", { code: error.code, message: error.message });
          // Invalid/expired tickets are final. Infrastructure failures must be retried, not silently lost.
          const finalErrors = ["Invalid or incomplete ad", "Mining session ended", "Daily ad limit reached"];
          return new Response(finalErrors.includes(error.message) ? "ignored" : "Retry", {
            status: finalErrors.includes(error.message) ? 200 : 500,
          });
        }
        return new Response("ok");
      },
    },
  },
});