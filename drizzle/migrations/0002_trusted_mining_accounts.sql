CREATE TABLE public.mining_accounts (
 user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
 balance numeric NOT NULL DEFAULT 0 CHECK (balance >= 0),
 sessions bigint[] NOT NULL DEFAULT '{}', boosts integer NOT NULL DEFAULT 0,
 since bigint NOT NULL DEFAULT (extract(epoch from clock_timestamp())*1000)::bigint,
 last_daily text, ad_tasks_day text, ad_tasks_done integer NOT NULL DEFAULT 0,
 ad_id uuid, ad_kind text, ad_ready bigint
);
GRANT SELECT ON public.mining_accounts TO authenticated;
GRANT ALL ON public.mining_accounts TO service_role;
ALTER TABLE public.mining_accounts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own account read" ON public.mining_accounts FOR SELECT TO authenticated USING (auth.uid()=user_id);
INSERT INTO public.mining_accounts(user_id) SELECT id FROM public.profiles ON CONFLICT DO NOTHING;
CREATE TABLE public.mining_activity (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 request_id uuid NOT NULL, action text NOT NULL, before_state jsonb NOT NULL, after_state jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(user_id,request_id)
);
GRANT SELECT ON public.mining_activity TO authenticated;
GRANT ALL ON public.mining_activity TO service_role;
ALTER TABLE public.mining_activity ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own activity read" ON public.mining_activity FOR SELECT TO authenticated USING(auth.uid()=user_id);
CREATE INDEX mining_activity_owner_time ON public.mining_activity(user_id,created_at DESC);
CREATE TABLE public.activity_reviews (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 review_bucket bigint NOT NULL, note text NOT NULL DEFAULT '', status text NOT NULL DEFAULT 'pending',
 result jsonb, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(user_id,review_bucket)
);
GRANT SELECT ON public.activity_reviews TO authenticated;
GRANT ALL ON public.activity_reviews TO service_role;
ALTER TABLE public.activity_reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own review read" ON public.activity_reviews FOR SELECT TO authenticated USING(auth.uid()=user_id);
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=_user_id AND r.role=_role)
 AND (_role <> 'admin' OR EXISTS(SELECT 1 FROM auth.users u WHERE u.id=_user_id AND lower(u.email)='mustafamalas1962@gmail.com' AND u.email_confirmed_at IS NOT NULL));
$$;
REVOKE INSERT,UPDATE,DELETE ON public.withdrawal_requests FROM authenticated,anon;
CREATE OR REPLACE FUNCTION public.mark_withdrawal_paid(p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Forbidden'; END IF;
 UPDATE public.withdrawal_requests SET status='paid', paid_at=clock_timestamp() WHERE id=p_id AND status='pending';
 IF NOT FOUND THEN RAISE EXCEPTION 'Request is not pending'; END IF;
END; $$;
REVOKE ALL ON FUNCTION public.mark_withdrawal_paid(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.mark_withdrawal_paid(uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.mining_account_action(
 p_user uuid,p_action text,p_request uuid,p_units integer,p_session_ms bigint,p_base numeric,p_boost numeric,p_rate numeric,
 p_daily numeric,p_ad_reward numeric,p_ad_limit integer,p_min_withdraw numeric,p_amount numeric DEFAULT 0,p_address text DEFAULT '',p_ticket uuid DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
 a public.mining_accounts%ROWTYPE; old_state jsonb; t bigint := (extract(epoch from clock_timestamp())*1000)::bigint;
 d text := to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD'); e bigint; extra numeric := 0; n integer; last_end bigint;
BEGIN
 INSERT INTO public.mining_accounts(user_id) VALUES(p_user) ON CONFLICT DO NOTHING;
 SELECT * INTO a FROM public.mining_accounts WHERE user_id=p_user FOR UPDATE;
 IF p_action <> 'sync' AND EXISTS(SELECT 1 FROM public.mining_activity WHERE user_id=p_user AND request_id=p_request) THEN
  RETURN to_jsonb(a) || jsonb_build_object('speed',cardinality(a.sessions)*p_base+a.boosts*p_boost,'active',cardinality(a.sessions));
 END IF;
 old_state := to_jsonb(a) - 'ad_id';
 FOREACH e IN ARRAY a.sessions LOOP
  extra := extra + greatest(0,least(t,e)-a.since)/1000.0*p_base*p_rate;
 END LOOP;
 SELECT max(x) INTO last_end FROM unnest(a.sessions) x;
 IF last_end IS NOT NULL THEN extra := extra + greatest(0,least(t,last_end)-a.since)/1000.0*a.boosts*p_boost*p_rate; END IF;
 a.balance := a.balance + extra; a.since := t;
 SELECT coalesce(array_agg(x),'{}') INTO a.sessions FROM unnest(a.sessions) x WHERE x>t;
 n := cardinality(a.sessions);
 IF n=0 THEN a.boosts:=0; END IF;
 IF a.ad_tasks_day IS DISTINCT FROM d THEN a.ad_tasks_done:=0; a.ad_tasks_day:=d; END IF;
 IF p_action IN ('start','start_all') THEN
  IF n >= p_units THEN RAISE EXCEPTION 'All units are active'; END IF;
  a.sessions := a.sessions || array_fill(t+p_session_ms,ARRAY[CASE WHEN p_action='start' THEN 1 ELSE p_units-n END]);
 ELSIF p_action='daily' THEN
  IF a.last_daily=d THEN RAISE EXCEPTION 'Daily reward already claimed'; END IF;
  a.balance:=a.balance+p_daily; a.last_daily:=d;
 ELSIF p_action IN ('begin_boost','begin_ad') THEN
  IF a.ad_id IS NOT NULL AND a.ad_ready>t-60000 THEN RAISE EXCEPTION 'Ad already pending'; END IF;
  IF p_action='begin_boost' AND n=0 THEN RAISE EXCEPTION 'Start mining first'; END IF;
  IF p_action='begin_ad' AND a.ad_tasks_done>=p_ad_limit THEN RAISE EXCEPTION 'Daily ad limit reached'; END IF;
  a.ad_id:=gen_random_uuid(); a.ad_kind:=p_action; a.ad_ready:=t+5000;
 ELSIF p_action='finish_ad' THEN
  IF a.ad_id IS NULL OR a.ad_id IS DISTINCT FROM p_ticket OR a.ad_ready>t OR t-a.ad_ready>60000 THEN RAISE EXCEPTION 'Invalid or incomplete ad'; END IF;
  IF a.ad_kind='begin_boost' THEN
   IF n=0 THEN RAISE EXCEPTION 'Mining session ended'; END IF;
   a.boosts:=a.boosts+1;
  ELSE
   IF a.ad_tasks_done>=p_ad_limit THEN RAISE EXCEPTION 'Daily ad limit reached'; END IF;
   a.balance:=a.balance+p_ad_reward; a.ad_tasks_done:=a.ad_tasks_done+1;
  END IF;
  a.ad_id:=NULL; a.ad_kind:=NULL; a.ad_ready:=NULL;
 ELSIF p_action='withdraw' THEN
  IF p_amount IS NULL OR p_amount<p_min_withdraw OR p_amount>a.balance OR length(trim(p_address))<10 THEN RAISE EXCEPTION 'Invalid withdrawal or insufficient balance'; END IF;
  INSERT INTO public.withdrawal_requests(user_id,amount,address,status) VALUES(p_user,p_amount,trim(p_address),'pending');
  a.balance:=a.balance-p_amount;
 ELSIF p_action<>'sync' THEN RAISE EXCEPTION 'Unknown action';
 END IF;
 UPDATE public.mining_accounts SET balance=a.balance,sessions=a.sessions,boosts=a.boosts,since=a.since,last_daily=a.last_daily,
 ad_tasks_day=a.ad_tasks_day,ad_tasks_done=a.ad_tasks_done,ad_id=a.ad_id,ad_kind=a.ad_kind,ad_ready=a.ad_ready WHERE user_id=p_user;
 IF p_action<>'sync' OR extra>0 THEN
  INSERT INTO public.mining_activity(user_id,request_id,action,before_state,after_state)
  VALUES(p_user,p_request,p_action,old_state,to_jsonb(a)-'ad_id');
 END IF;
 RETURN to_jsonb(a) || jsonb_build_object('speed',cardinality(a.sessions)*p_base+a.boosts*p_boost,'active',cardinality(a.sessions));
END; $$;
REVOKE ALL ON FUNCTION public.mining_account_action(uuid,text,uuid,integer,bigint,numeric,numeric,numeric,numeric,numeric,integer,numeric,numeric,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.mining_account_action(uuid,text,uuid,integer,bigint,numeric,numeric,numeric,numeric,numeric,integer,numeric,numeric,text,uuid) TO service_role;
