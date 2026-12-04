import { describe, expect, it } from "vitest";
import { REFERRAL_RATE, telegramInviteLink } from "@/lib/telegram";

describe("Telegram invitations", () => {
  it("uses the actual bot and the inviter Telegram ID in the start payload", () => {
    expect(telegramInviteLink(123456789)).toBe("https://t.me/NeonMiningPro_bot?start=ref_123456789");
  });
  it("rejects URL fragments masquerading as Telegram IDs", () => {
    expect(() => telegramInviteLink("123&start=ref_456")).toThrow();
  });
  it("awards a ten-percent mining referral bonus", () => {
    expect(REFERRAL_RATE).toBe(0.10);
    expect(100 * REFERRAL_RATE).toBe(10);
  });
});