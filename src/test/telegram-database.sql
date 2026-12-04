-- Run with privileged test transport. All fixture writes roll back in the inner block.
DO $$
DECLARE inviter uuid; invitee uuid; c uuid:=gen_random_uuid(); amount numeric; snapshot jsonb; result text;
BEGIN
 BEGIN
  SELECT id INTO inviter FROM public.profiles WHERE NOT EXISTS(SELECT 1 FROM public.telegram_identities WHERE user_id=profiles.id) ORDER BY created_at LIMIT 1;
  SELECT id INTO invitee FROM public.profiles WHERE id<>inviter AND NOT EXISTS(SELECT 1 FROM public.telegram_identities WHERE user_id=profiles.id) ORDER BY created_at LIMIT 1;
  IF inviter IS NULL OR invitee IS NULL THEN RAISE EXCEPTION 'Requires two unlinked profile fixtures'; END IF;
  INSERT INTO public.telegram_identities(telegram_id,user_id,username) VALUES(900000000000001,inviter,'test_inviter');
  PERFORM public.telegram_bot_start(900000000000002,'test_friend',NULL,900000000000001);
  -- Repeated starts cannot replace first-touch attribution or duplicate a referral.
  PERFORM public.telegram_bot_start(900000000000002,'test_friend',NULL,900000000000001);
  IF (SELECT count(*) FROM public.telegram_referrals WHERE invitee_id=900000000000002)<>1 THEN RAISE EXCEPTION 'Duplicate referral'; END IF;
  INSERT INTO public.telegram_link_codes(code,user_id) VALUES(c,invitee);
  SELECT public.telegram_bot_start(900000000000002,'test_friend',c,NULL) INTO result;
  IF result<>'linked' THEN RAISE EXCEPTION 'Link failed'; END IF;
  SELECT public.telegram_bot_start(900000000000002,'test_friend',c,NULL) INTO result;
  IF result<>'expired' THEN RAISE EXCEPTION 'Code reused'; END IF;
  INSERT INTO public.mining_accounts(user_id) VALUES(inviter),(invitee) ON CONFLICT DO NOTHING;
  UPDATE public.mining_accounts SET balance=0,sessions='{}',boosts=0,since=1000 WHERE user_id IN (inviter,invitee);
  UPDATE public.mining_accounts SET sessions=ARRAY[3000::bigint] WHERE user_id=invitee;
  UPDATE public.mining_accounts SET since=2000,balance=0.00000015 WHERE user_id=invitee;
  SELECT bonus_earned INTO amount FROM public.telegram_referrals WHERE invitee_id=900000000000002;
  IF amount<>0.000000015 THEN RAISE EXCEPTION 'Expected exact 10%% mining bonus, got %',amount; END IF;
  -- A task reward with no settled mining time must not yield a referral bonus.
  UPDATE public.mining_accounts SET balance=balance+5,sessions='{}' WHERE user_id=invitee;
  IF (SELECT bonus_earned FROM public.telegram_referrals WHERE invitee_id=900000000000002)<>amount THEN RAISE EXCEPTION 'Task reward yielded mining bonus'; END IF;
  SELECT public.mining_account_action(inviter,'sync',gen_random_uuid(),25,86400000,15,5,0.00000001,5,5,3,50000) INTO snapshot;
  IF (snapshot->>'balance')::numeric<>amount THEN RAISE EXCEPTION 'Bonus not credited to inviter'; END IF;
  SELECT public.mining_account_action(inviter,'sync',gen_random_uuid(),25,86400000,15,5,0.00000001,5,5,3,50000) INTO snapshot;
  IF (snapshot->>'balance')::numeric<>amount THEN RAISE EXCEPTION 'Bonus credited twice'; END IF;
  IF has_table_privilege('authenticated','public.telegram_referrals','INSERT') OR has_table_privilege('authenticated','public.telegram_referrals','UPDATE') THEN RAISE EXCEPTION 'Browser can write referral bonuses'; END IF;
  IF has_function_privilege('authenticated','public.telegram_bot_start(bigint,text,uuid,bigint)','EXECUTE') THEN RAISE EXCEPTION 'Browser can impersonate Telegram'; END IF;
  RAISE EXCEPTION 'All Telegram database checks passed' USING ERRCODE='ZX001';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN
  RAISE NOTICE 'PASS: first-touch, duplicates, single-use codes, 10%% mining-only bonus, atomic credit, no browser writes; fixture writes rolled back';
 END;
END $$;