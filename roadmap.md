# Requested changes
- [x] Remove the numbered mining-unit grid without changing the 25-unit limit.
- [x] Store account state centrally and settle earnings through trusted, atomic server operations.
- [x] AI activity review removed at user request.
- [ ] Verify cross-device synchronization of boosts and daily task status (outside the current balance/speed test request).
- [ ] Test owner-only admin access and marking withdrawals paid.
- [x] Test server-controlled balance/speed calculations and browser-storage tampering for the current request.
- [x] Install Monetag zone 12372271 and replace the simulated ad with rewarded interstitials.
- [x] Verify no ad reward on SDK failure or cancellation and retain server-owned account state.
- [x] Translate all screens into English with an EN / TR language control.
- [x] Verify the new ad and language flows on mobile before publishing.- [x] Pause the wallet section (no new withdrawals; wallet shows paused notice).

- [ ] Ad rewards wait on the Monetag postback secret and postback URL being set in Monetag (user declined the secret form).
- [x] Multi-language: ar, ru, de, es, hi, fr, zh with a language menu.
- [x] Remove the Account Activity Review section.
- [x] Telegram invite link + invited friends list: verified bot connection, signed-in link creation, first-touch attribution, duplicate prevention and atomic 10% mining-only bonus settlement.
- [ ] Register the Telegram webhook and verify a real bot Start/Connect event after deployment: current public endpoint still serves the previous version (404); requires publishing/deploying this version, then the user connecting their real Telegram account.
- [ ] Ad counters: show "Daily Limit Reached" at 3/3; counts rise only after Monetag postback (waits on secret).
