export const TELEGRAM_BOT = "NeonMiningPro_bot";
export const TELEGRAM_CHANNEL = "https://t.me/NeonMiningOfficial";


export const REFERRAL_RATE = 0.10;
export function telegramInviteLink(id: number | string) {
  if (!/^\d{1,16}$/.test(String(id))) throw new Error("Invalid Telegram ID");
  return `https://t.me/${TELEGRAM_BOT}?start=ref_${id}`;
}
