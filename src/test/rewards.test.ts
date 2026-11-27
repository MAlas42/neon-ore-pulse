import { describe, expect, it } from "vitest";

import { DAILY_REWARD } from "@/lib/rewards";

describe("Daily login reward", () => {
  it("awards 5 COIN", () => {
    expect(DAILY_REWARD).toBe(5);
  });
});