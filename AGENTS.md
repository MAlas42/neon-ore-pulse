<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

- Keep the withdrawal minimum in `src/lib/withdrawal.ts` so the wallet and rule tests share one source of truth.
- Keep task reward amounts in `src/lib/rewards.ts` so task payouts and rule tests share one source of truth.
- Keep the mining unit count and 24-hour session length in `src/lib/mining.ts` so the mining screen and rule tests share one source of truth.

- Admin access is the `admin` row in public.user_roles (granted to the owner email by the signup trigger); /admin lives under _authenticated and checks the role, RLS enforces it.
- Account state is authoritative in public.mining_accounts; the service-only atomic mining_account_action RPC receives rule constants from the shared libraries, so browser state cannot mint rewards and concurrent devices cannot double-claim.
- Withdrawals are debited and inserted atomically by mining_account_action; authenticated clients cannot insert or update requests directly, and the owner-role-gated mark_withdrawal_paid RPC controls payment status.
- Private account queries are keyed by authenticated user ID and cleared on identity changes; poll server snapshots without computing authoritative earnings in the browser to synchronize devices.
- Account security regression tests mock only the server-function transport and database client, keeping the real input validator and handler under test; validate actual settlement and database write blocking separately in a signed-in browser.
- Ad rewards are granted only by the secret-checked Monetag postback at /api/public/monetag-postback (ymid = server ad ticket); browsers cannot submit finish_ad, because SDK promise results are forgeable.
- Ad tickets last 15 minutes, have no simulated minimum duration, and can be cancelled without rewards; retry transient postback failures so confirmed rewards are not lost.
- Every mining start settles prior earnings before resetting temporary boosts and invalidating pending boost tickets; expired sessions clear boosts so speed never carries into a new session.
- UI text uses useLanguage().t(en, tr, vars?) from src/lib/language.tsx; other languages are looked up by the English text in src/lib/translations.ts (add every new string there), placeholders are {name}; only the language choice is kept in browser storage.
- WALLET_PAUSED in src/lib/withdrawal.ts pauses withdrawals in both the wallet screen and the server action.
- Telegram identities are linked by short-lived, single-use account codes confirmed only by the secret-checked bot webhook; referral attribution is first-touch and immutable, and ordinary clients can only read their own referrals.
- Referral bonuses accrue from settled session/boost time, excluding task rewards and deposits; the account RPC atomically credits unpaid bonus ledger amounts on the inviter's next sync. Keep the mining-bonus trigger arguments aligned with the shared mining constants.
