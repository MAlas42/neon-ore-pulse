import { describe, expect, it } from "vitest";

import { MIN_WITHDRAW } from "@/lib/withdrawal";

describe("Withdrawal limit", () => {
  it("requires a minimum withdrawal of 50,000 COIN", () => {
    expect(MIN_WITHDRAW).toBe(50_000);
  });
});