import { describe, expect, it } from "vitest";

import { MINING_UNITS, SESSION_MS } from "@/lib/mining";

describe("24-hour mining units", () => {
  it("offers 25 mining units", () => {
    expect(MINING_UNITS).toBe(25);
  });

  it("runs each unit for 24 hours", () => {
    expect(SESSION_MS).toBe(24 * 3600 * 1000);
  });
});
