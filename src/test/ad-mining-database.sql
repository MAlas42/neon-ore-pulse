-- Privileged regression check. Fixtures and rewards roll back; browser completion stays forbidden.
DO $test$
DECLARE u uuid; a jsonb; ticket uuid; req uuid; i int; t bigint; before_balance numeric;
BEGIN
 BEGIN
  SELECT id INTO u FROM public.profiles ORDER BY created_at DESC LIMIT 1;
  IF u IS NULL THEN RAISE EXCEPTION 'Requires a profile fixture'; END IF;
  t := (extract(epoch from clock_timestamp())*1000)::bigint;
  INSERT INTO public.mining_accounts(user_id) VALUES(u) ON CONFLICT DO NOTHING;
  UPDATE public.mining_accounts SET balance=0,sessions='{}',boosts=0,since=t,ad_id=NULL,ad_kind=NULL,ad_ready=NULL,
   ad_tasks_day=to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD'),ad_tasks_done=0 WHERE user_id=u;
  FOR i IN 1..3 LOOP
   a:=public.mining_account_action(u,'begin_ad',gen_random_uuid(),25,86400000,15,5,0.00000001,5,5,3,50000);
   ticket:=(a->>'ad_id')::uuid; req:=gen_random_uuid();
   -- A provider callback can be immediate; there is no simulated five-second wait.
   a:=public.mining_account_action(u,'finish_ad',req,25,86400000,15,5,0.00000001,5,5,3,50000,0,'',ticket);
   IF (a->>'balance')::numeric<>i*5 OR (a->>'ad_tasks_done')::int<>i THEN RAISE EXCEPTION 'Expected +5 COIN and counter %',i; END IF;
   a:=public.mining_account_action(u,'finish_ad',req,25,86400000,15,5,0.00000001,5,5,3,50000,0,'',ticket);
   IF (a->>'balance')::numeric<>i*5 THEN RAISE EXCEPTION 'Duplicate postback paid twice'; END IF;
  END LOOP;
  BEGIN
   PERFORM public.mining_account_action(u,'begin_ad',gen_random_uuid(),25,86400000,15,5,0.00000001,5,5,3,50000);
   RAISE EXCEPTION 'Fourth ad was accepted';
  EXCEPTION WHEN raise_exception THEN
   IF SQLERRM<>'Daily ad limit reached' THEN RAISE; END IF;
  END;
  a:=public.mining_account_action(u,'start',gen_random_uuid(),25,86400000,15,5,0.00000001,5,5,3,50000);
  a:=public.mining_account_action(u,'begin_boost',gen_random_uuid(),25,86400000,15,5,0.00000001,5,5,3,50000);
  ticket:=(a->>'ad_id')::uuid;
  -- Confirmed ads taking over one minute still settle.
  UPDATE public.mining_accounts SET ad_ready=t-120000 WHERE user_id=u;
  a:=public.mining_account_action(u,'finish_ad',gen_random_uuid(),25,86400000,15,5,0.00000001,5,5,3,50000,0,'',ticket);
  IF (a->>'boosts')::int<>1 OR (a->>'speed')::numeric<>20 THEN RAISE EXCEPTION 'Expected +5 TH/s boost'; END IF;
  a:=public.mining_account_action(u,'start',gen_random_uuid(),25,86400000,15,5,0.00000001,5,5,3,50000);
  IF (a->>'boosts')::int<>0 OR (a->>'speed')::numeric<>30 THEN RAISE EXCEPTION 'New start retained old boost'; END IF;
  a:=public.mining_account_action(u,'begin_boost',gen_random_uuid(),25,86400000,15,5,0.00000001,5,5,3,50000);
  ticket:=(a->>'ad_id')::uuid;
  a:=public.mining_account_action(u,'cancel_ad',gen_random_uuid(),25,86400000,15,5,0.00000001,5,5,3,50000,0,'',ticket);
  IF (a->>'boosts')::int<>0 OR a->>'ad_id' IS NOT NULL THEN RAISE EXCEPTION 'Cancellation failed'; END IF;
  a:=public.mining_account_action(u,'begin_boost',gen_random_uuid(),25,86400000,15,5,0.00000001,5,5,3,50000);
  ticket:=(a->>'ad_id')::uuid;
  a:=public.mining_account_action(u,'finish_ad',gen_random_uuid(),25,86400000,15,5,0.00000001,5,5,3,50000,0,'',ticket);
  UPDATE public.mining_accounts SET sessions=ARRAY[t-1],since=t-1000 WHERE user_id=u;
  a:=public.mining_account_action(u,'sync',gen_random_uuid(),25,86400000,15,5,0.00000001,5,5,3,50000);
  IF (a->>'speed')::numeric<>0 OR (a->>'boosts')::int<>0 THEN RAISE EXCEPTION 'Expired session retained speed'; END IF;
  a:=public.mining_account_action(u,'start',gen_random_uuid(),25,86400000,15,5,0.00000001,5,5,3,50000);
  IF (a->>'speed')::numeric<>15 OR (a->>'boosts')::int<>0 THEN RAISE EXCEPTION 'Restart did not use base speed'; END IF;
  IF has_function_privilege('authenticated','public.mining_account_action(uuid,text,uuid,integer,bigint,numeric,numeric,numeric,numeric,numeric,integer,numeric,numeric,text,uuid)','EXECUTE') THEN RAISE EXCEPTION 'Browser can grant rewards'; END IF;
  RAISE EXCEPTION 'PASS: ad rewards, counters, duplicate protection, limit, boost, resets, cancellation, permissions' USING ERRCODE='ZX001';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN RAISE NOTICE 'PASS: all ad/mining database rules; fixture changes rolled back';
 END;
END $test$;