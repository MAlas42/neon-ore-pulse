import { describe, expect, it } from "vitest";

import { AD_TASK_REWARD, DAILY_REWARD } from "@/lib/rewards";

describe("Daily login reward", () => {
  it("awards 5 COIN", () => {
    expect(DAILY_REWARD).toBe(5);
  });
});

describe("Extra ad reward", () => {
  it("awards 5 COIN per ad", () => {
    expect(AD_TASK_REWARD).toBe(5);
  });
});