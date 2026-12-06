import { afterEach, describe, expect, it } from "vitest";
import { watchRewardedAd } from "@/lib/monetag";

const ticket = "5db1d124-552f-4854-a447-8b5a4b42028e";
afterEach(() => { delete window.show_12372271; });

describe("Rewarded ad result", () => {
  it("accepts a valued ad from our zone", async () => {
    window.show_12372271 = async () => ({ reward_event_type: "valued", zone_id: 12372271 });
    await expect(watchRewardedAd(ticket, "begin_ad")).resolves.toBeUndefined();
  });
  it("accepts SDK completion without a payload but does not grant any client reward", async () => {
    window.show_12372271 = async () => undefined;
    await expect(watchRewardedAd(ticket, "begin_ad")).resolves.toBeUndefined();
  });
  it("passes the server ticket and placement to the SDK", async () => {
    let received: unknown;
    window.show_12372271 = async (options) => { received = options; return undefined; };
    await watchRewardedAd(ticket, "begin_ad");
    expect(received).toEqual({ type: "end", ymid: ticket, requestVar: "begin_ad" });
  });
  it("rejects another zone", async () => {
    window.show_12372271 = async () => ({ reward_event_type: "valued", zone_id: 999 });
    await expect(watchRewardedAd(ticket, "begin_ad")).rejects.toThrow();
  });
  it("gives no reward when the user closes the ad or it errors", async () => {
    window.show_12372271 = async () => { throw new Error("Rejected"); };
    await expect(watchRewardedAd(ticket, "begin_ad")).rejects.toThrow();
  });
  it("gives no reward for a non-valued ad", async () => {
    window.show_12372271 = async () => ({ reward_event_type: "non_valued", zone_id: 12372271 });
    await expect(watchRewardedAd(ticket, "begin_boost")).rejects.toThrow();
  });
  it("fails when the ad script is unavailable", async () => {
    await expect(watchRewardedAd(ticket, "begin_boost")).rejects.toThrow();
  });
});