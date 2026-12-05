export const MONETAG_ZONE = "12372271";
export type MonetagResult = { reward_event_type?: string; zone_id?: number | string };
declare global {
  interface Window {
    show_12372271?: (options?: { type: "end"; ymid: string; requestVar: string }) => Promise<MonetagResult | undefined>;
  }
}

// SDK completion can resolve without a payload; only the server postback grants rewards.
export async function watchRewardedAd(ticket: string, placement: "begin_boost" | "begin_ad") {
  const show = window.show_12372271;
  if (!show) throw new Error("ad_unavailable");
  const result = await show({ type: "end", ymid: ticket, requestVar: placement });
  if ((result?.reward_event_type !== undefined && result.reward_event_type !== "valued") ||
      (result?.zone_id !== undefined && String(result.zone_id) !== MONETAG_ZONE)) {
    throw new Error("ad_not_completed");
  }
}