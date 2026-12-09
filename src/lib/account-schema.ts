import { z } from "zod";

export const AD_TASKS = 3;
export const accountSchema = z.object({
  user_id: z.string(), balance: z.coerce.number(), since: z.number(),
  sessions: z.array(z.number()), boosts: z.number(), speed: z.number(), active: z.number(),
  last_daily: z.string().nullable(), ad_tasks_day: z.string().nullable(), ad_tasks_done: z.number(),
  ad_id: z.string().nullable(), ad_kind: z.string().nullable(), ad_ready: z.number().nullable(),
});
export type Account = z.infer<typeof accountSchema>;
export const accountActionSchema = z.object({
  // finish_ad is deliberately absent: only the verified Monetag postback can complete an ad.
action: z.enum(["sync", "start", "start_all", "daily", "begin_boost", "begin_ad", "finish_ad", "cancel_ad", "withdraw"]),
  
  requestId: z.uuid(),
  amount: z.number().finite().nonnegative().optional(),
  address: z.string().max(300).optional(), ticket: z.uuid().optional(),
}).strict().refine((input) => input.action !== "cancel_ad" || !!input.ticket, { message: "Cancellation requires an ad ticket" });
export type AccountAction = z.infer<typeof accountActionSchema>;
export const reviewSchema = z.object({
  risk: z.enum(["low", "medium", "high", "insufficient_data"]),
  summary: z.string(), issues: z.array(z.object({ explanation: z.string(), evidence: z.string() })),
  recommendation: z.string(),
});
