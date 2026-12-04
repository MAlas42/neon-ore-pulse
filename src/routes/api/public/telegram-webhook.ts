import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const updateSchema = z.object({
  update_id: z.number().int().nonnegative(),
  message: z.object({
    chat: z.object({ id: z.number().int(), type: z.string() }),
    from: z.object({ id: z.number().int().positive().max(Number.MAX_SAFE_INTEGER), username: z.string().max(64).optional(), is_bot: z.boolean().optional() }),
    text: z.string().max(4096).optional(),
  }).optional(),
});

export const Route = createFileRoute("/api/public/telegram-webhook")({
  server: { handlers: {
    POST: async ({ request }) => {
      const { telegramWebhookSecret, sendTelegramMessage } = await import("@/lib/telegram.server");
      const given = request.headers.get("X-Telegram-Bot-Api-Secret-Token") ?? "";
      const expected = await telegramWebhookSecret();
      // Fixed-length, constant-work comparison; no credentials in responses or logs.
      let diff = given.length ^ expected.length;
      for (let i = 0; i < expected.length; i++) diff |= (given.charCodeAt(i) || 0) ^ expected.charCodeAt(i);
      if (diff !== 0) return new Response("Unauthorized", { status: 401 });
      const raw = await request.text();
      if (raw.length > 16000) return new Response("Too large", { status: 413 });
      let json: unknown;
      try { json = JSON.parse(raw); } catch { return new Response("Bad request", { status: 400 }); }
      const parsed = updateSchema.safeParse(json);
      if (!parsed.success) return new Response("Bad request", { status: 400 });
      const m = parsed.data.message;
      if (!m || m.chat.type !== "private" || m.from.is_bot || m.chat.id !== m.from.id) return new Response("ignored");
      const match = /^\/start(?:@NeonMiningPro_bot)?(?:\s+(ref_\d{1,16}|link_[0-9a-f-]{36}))?\s*$/.exec(m.text ?? "");
      if (!match) return new Response("ignored");
      const payload = match[1] ?? "";
      const code = payload.startsWith("link_") ? z.uuid().safeParse(payload.slice(5)) : null;
      if (code && !code.success) return new Response("ignored");
      const inviter = payload.startsWith("ref_") ? Number(payload.slice(4)) : null;
      if (inviter !== null && !Number.isSafeInteger(inviter)) return new Response("ignored");
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const result = await supabaseAdmin.rpc("telegram_bot_start", {
        p_id: m.from.id, p_username: m.from.username ?? "",
        ...(code?.success ? { p_code: code.data } : {}),
        ...(inviter !== null ? { p_inviter: inviter } : {}),
      });
      if (result.error) return new Response("Retry", { status: 500 });
      const texts: Record<string, string> = {
        linked: "Telegram connected. Return to NeonMine to see your personal invitation link.\nTelegram bağlandı. Kişisel davet linkinizi görmek için NeonMine'a dönün.",
        expired: "This connection link has expired or was used. Request a new link in NeonMine.\nBu bağlantı süresi dolmuş veya kullanılmış. NeonMine'dan yeni bağlantı alın.",
        already_linked: "This Telegram or app account is already connected.\nBu Telegram veya uygulama hesabı zaten bağlı.",
        self_invite: "You cannot invite yourself.\nKendinizi davet edemezsiniz.",
        started: "Welcome to NeonMine! Sign in and connect Telegram in Tasks.\nNeonMine'a hoş geldiniz! Giriş yapıp Görevler'den Telegram'ı bağlayın.",
      };
      await sendTelegramMessage(m.chat.id, `${texts[result.data] ?? texts["started"]}\nhttps://neon-ore-pulse.lovable.app/?tab=gorevler`);
      return new Response("ok");
    },
  } },
});