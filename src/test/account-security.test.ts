import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({
  rpc: vi.fn(),
  middleware: vi.fn(),
  userId: "2c3204c8-d2c6-424b-979f-2c06b2920d37",
}));

vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: "validated-auth" }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc: harness.rpc } }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validate: (input: unknown) => unknown = (input) => input;
    const builder = {
      middleware: (middleware: unknown) => { harness.middleware(middleware); return builder; },
      inputValidator: (validator: (input: unknown) => unknown) => { validate = validator; return builder; },
      handler: (handler: (input: unknown) => unknown) => (options: { data: unknown }) => handler({
        data: validate(options.data),
        context: {
          userId: harness.userId,
          supabase: {
            from: () => ({ select: () => ({ eq: () => ({ order: () => {
              const result = { data: [], error: null };
              return { ...result, limit: () => result };
            } }) }) }),
          },
        },
      }),
    };
    return builder;
  },
}));

import { changeAccount } from "@/lib/account.functions";

const requestId = "5db1d124-552f-4854-a447-8b5a4b42028e";
const serverAccount = {
  user_id: harness.userId, balance: 0.0000042, since: 1795938000000,
  sessions: [1796024400000], boosts: 1, speed: 20, active: 1,
  last_daily: null, ad_tasks_day: "2026-11-29", ad_tasks_done: 0,
  ad_id: null, ad_kind: null, ad_ready: null,
};

describe("Server-controlled account boundary", () => {
  afterEach(() => vi.unstubAllEnvs());
  beforeEach(() => {
    harness.rpc.mockReset();
    harness.rpc.mockResolvedValue({ data: serverAccount, error: null });
    localStorage.clear();
    sessionStorage.clear();
  });

  it("requires validated authentication on the account action", () => {
    expect(harness.middleware).toHaveBeenCalledWith(["validated-auth"]);
  });

  it("passes trusted mining rules and authenticated identity to the atomic server calculation", async () => {
    await changeAccount({ data: { action: "sync", requestId } });
    expect(harness.rpc).toHaveBeenCalledExactlyOnceWith("mining_account_action", {
      p_user: harness.userId, p_action: "sync", p_request: requestId,
      p_units: 25, p_session_ms: 86400000, p_base: 15, p_boost: 5,
      p_rate: 0.00000001, p_daily: 5, p_ad_reward: 5, p_ad_limit: 3,
      p_min_withdraw: 50000,
    });
  });

  it("returns persisted balance and server-computed speed despite forged browser storage", async () => {
    const forged = JSON.stringify({ balance: 999999999, speed: 999999999, boosts: 999999 });
    localStorage.setItem("neonmine-state-v1", forged);
    localStorage.setItem("balance", "999999999");
    sessionStorage.setItem("neonmine-state-v1", forged);
    const result = await changeAccount({ data: { action: "sync", requestId } });
    expect(result.account.balance).toBe(0.0000042);
    expect(result.account.speed).toBe(20);
    expect(result.account.active).toBe(1);
    expect(result.account.boosts).toBe(1);
  });

  it.each(["balance", "speed", "boosts", "sessions", "user_id", "p_rate", "p_daily", "since"])(
    "rejects a client-submitted %s override before invoking the calculation",
    async (field) => {
      const input = { action: "sync", requestId, [field]: 999999999 };
      await expect(async () => changeAccount({ data: input })).rejects.toThrow();
      expect(harness.rpc).not.toHaveBeenCalled();
    },
  );

  it("does not return a forged or optimistic balance when server settlement fails", async () => {
    harness.rpc.mockResolvedValue({ data: null, error: { message: "denied" } });
    await expect(changeAccount({ data: { action: "sync", requestId } })).rejects.toThrow();
  });

  it("refuses browser-submitted ad completion so only the verified postback can reward", async () => {
    const input = { action: "finish_ad", requestId, ticket: requestId };
    await expect(async () => changeAccount({ data: input })).rejects.toThrow();
    expect(harness.rpc).not.toHaveBeenCalled();
  });
  it("does not create ad tickets when verified reward delivery is not configured", async () => {
    vi.stubEnv("MONETAG_POSTBACK_SECRET", "");
    await expect(changeAccount({ data: { action: "begin_ad", requestId } })).rejects.toThrow("ad_not_configured");
    expect(harness.rpc).not.toHaveBeenCalled();
  });
  it("requires the exact ticket for cancellation", async () => {
    await expect(async () => changeAccount({ data: { action: "cancel_ad", requestId } })).rejects.toThrow();
    expect(harness.rpc).not.toHaveBeenCalled();
    await changeAccount({ data: { action: "cancel_ad", requestId, ticket: requestId } });
    expect(harness.rpc).toHaveBeenCalledWith("mining_account_action", expect.objectContaining({
      p_user: harness.userId, p_action: "cancel_ad", p_ticket: requestId,
    }));
  });
  it("preserves the daily ad limit error rather than hiding its cause", async () => {
    vi.stubEnv("MONETAG_POSTBACK_SECRET", "test-only-configured");
    harness.rpc.mockResolvedValue({ data: null, error: { code: "P0001", message: "Daily ad limit reached" } });
    await expect(changeAccount({ data: { action: "begin_ad", requestId } })).rejects.toThrow("ad_limit");
  });

  it("refuses new withdrawals while the wallet is paused", async () => {
    const input = { action: "withdraw", requestId, amount: 50000, address: "0x1234567890abcdef" };
    await expect(changeAccount({ data: input })).rejects.toThrow();
    expect(harness.rpc).not.toHaveBeenCalled();
  });
});