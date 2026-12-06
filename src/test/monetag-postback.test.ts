import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({
  rpc: vi.fn(), owner: vi.fn(),
  get: undefined as undefined | ((input: { request: Request }) => Promise<Response>),
}));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: { server: { handlers: { GET: (input: { request: Request }) => Promise<Response> } } }) => {
    harness.get = options.server.handlers.GET;
    return options;
  },
}));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {
  rpc: harness.rpc,
  from: () => ({ select: () => ({ eq: () => ({ maybeSingle: harness.owner }) }) }),
} }));
import "@/routes/api/public/monetag-postback";

const ticket = "5db1d124-552f-4854-a447-8b5a4b42028e";
async function postback(secret = "test-only-shared-secret", reward = "valued") {
  if (!harness.get) throw new Error("Missing postback handler");
  const url = new URL("https://example.test/api/public/monetag-postback");
  url.search = new URLSearchParams({ secret, ymid: ticket, zone_id: "12372271", reward_event_type: reward }).toString();
  return harness.get({ request: new Request(url) });
}
describe("Verified Monetag reward delivery", () => {
  beforeEach(() => {
    vi.stubEnv("MONETAG_POSTBACK_SECRET", "test-only-shared-secret");
    harness.rpc.mockReset(); harness.owner.mockReset();
    harness.owner.mockResolvedValue({ data: { user_id: "test-account" }, error: null });
    harness.rpc.mockResolvedValue({ error: null });
  });
  afterEach(() => vi.unstubAllEnvs());
  it("rejects forged callbacks before reading or rewarding an account", async () => {
    expect((await postback("wrong-secret")).status).toBe(401);
    expect(harness.owner).not.toHaveBeenCalled();
    expect(harness.rpc).not.toHaveBeenCalled();
  });
  it("ignores non-valued events without granting a reward", async () => {
    expect(await (await postback("test-only-shared-secret", "non_valued")).text()).toBe("ignored");
    expect(harness.rpc).not.toHaveBeenCalled();
  });
  it("settles exactly the server ticket using the 5 COIN reward and 3-ad limit", async () => {
    expect(await (await postback()).text()).toBe("ok");
    expect(harness.rpc).toHaveBeenCalledExactlyOnceWith("mining_account_action", expect.objectContaining({
      p_user: "test-account", p_action: "finish_ad", p_ticket: ticket, p_request: ticket,
      p_ad_reward: 5, p_ad_limit: 3, p_boost: 5,
    }));
  });
  it("asks the provider to retry temporary settlement failures instead of discarding the reward", async () => {
    harness.rpc.mockResolvedValue({ error: { code: "08006", message: "Connection failure" } });
    expect((await postback()).status).toBe(500);
  });
  it("acknowledges expired tickets as final without retrying forever", async () => {
    harness.rpc.mockResolvedValue({ error: { code: "P0001", message: "Invalid or incomplete ad" } });
    const response = await postback();
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("ignored");
  });
});