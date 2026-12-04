export async function telegramWebhookSecret() {
  const key = process.env["TELEGRAM_API_KEY"];
  if (!key) throw new Error("Telegram is not connected");
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`telegram-webhook:${key}`));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function sendTelegramMessage(chatId: number, text: string) {
  const key = process.env["TELEGRAM_API_KEY"];
  const gatewayKey = process.env["LOVABLE_API_KEY"];
  if (!key || !gatewayKey) throw new Error("Telegram is not connected");
  const response = await fetch("https://connector-gateway.lovable.dev/telegram/sendMessage", {
    method: "POST",
    headers: { Authorization: `Bearer ${gatewayKey}`, "X-Connection-Api-Key": key, "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
  });
  if (!response.ok) { console.error("Telegram message failed", response.status); throw new Error("Telegram message failed"); }
  const data = await response.json() as { ok?: boolean };
  if (!data.ok) throw new Error("Telegram message failed");
}