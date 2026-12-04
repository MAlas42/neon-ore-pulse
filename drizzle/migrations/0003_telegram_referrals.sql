CREATE TABLE public.telegram_identities (telegram_id bigint PRIMARY KEY, user_id uuid UNIQUE REFERENCES public.profiles(id), username text, created_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.telegram_identities TO authenticated; GRANT ALL ON public.telegram_identities TO service_role;
ALTER TABLE public.telegram_identities ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Read own Telegram identity" ON public.telegram_identities FOR SELECT TO authenticated USING (user_id=auth.uid());
CREATE TABLE public.telegram_link_codes (code uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES public.profiles(id), expires_at timestamptz NOT NULL DEFAULT now()+interval '10 minutes', used_at timestamptz);
GRANT ALL ON public.telegram_link_codes TO service_role;
ALTER TABLE public.telegram_link_codes ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.telegram_referrals (invitee_id bigint PRIMARY KEY REFERENCES public.telegram_identities(telegram_id), inviter_id bigint NOT NULL REFERENCES public.telegram_identities(telegram_id), username text, joined_at timestamptz NOT NULL DEFAULT now(), bonus_earned numeric NOT NULL DEFAULT 0, bonus_paid numeric NOT NULL DEFAULT 0, CONSTRAINT no_self_invite CHECK(invitee_id<>inviter_id));
GRANT SELECT ON public.telegram_referrals TO authenticated; GRANT ALL ON public.telegram_referrals TO service_role;
ALTER TABLE public.telegram_referrals ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Read own invites" ON public.telegram_referrals FOR SELECT TO authenticated USING (EXISTS(SELECT 1 FROM public.telegram_identities t WHERE t.telegram_id=inviter_id AND t.user_id=auth.uid()));
CREATE FUNCTION public.telegram_bot_start(p_id bigint,p_username text,p_code uuid DEFAULT NULL,p_inviter bigint DEFAULT NULL) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE is_new boolean; owner_id uuid; linked_id uuid;
BEGIN
 INSERT INTO public.telegram_identities(telegram_id,username) VALUES(p_id,p_username) ON CONFLICT DO NOTHING;
 is_new:=FOUND;
 SELECT user_id INTO linked_id FROM public.telegram_identities WHERE telegram_id=p_id FOR UPDATE;
 UPDATE public.telegram_identities SET username=p_username WHERE telegram_id=p_id;
 UPDATE public.telegram_referrals SET username=p_username WHERE invitee_id=p_id;
 IF is_new AND p_inviter IS NOT NULL AND p_inviter<>p_id AND EXISTS(SELECT 1 FROM public.telegram_identities WHERE telegram_id=p_inviter AND user_id IS NOT NULL) THEN
 INSERT INTO public.telegram_referrals(invitee_id,inviter_id,username) VALUES(p_id,p_inviter,p_username) ON CONFLICT DO NOTHING;
 END IF;
 IF p_code IS NOT NULL THEN
 SELECT user_id INTO owner_id FROM public.telegram_link_codes WHERE code=p_code AND expires_at>now() AND used_at IS NULL FOR UPDATE;
 IF owner_id IS NULL THEN RETURN 'expired'; END IF;
 IF (linked_id IS NOT NULL AND linked_id<>owner_id) OR EXISTS(SELECT 1 FROM public.telegram_identities WHERE user_id=owner_id AND telegram_id<>p_id) THEN RETURN 'already_linked'; END IF;
 IF EXISTS(SELECT 1 FROM public.telegram_referrals r JOIN public.telegram_identities i ON i.telegram_id=r.inviter_id WHERE r.invitee_id=p_id AND i.user_id=owner_id) THEN RETURN 'self_invite'; END IF;
 UPDATE public.telegram_identities SET user_id=owner_id WHERE telegram_id=p_id;
 UPDATE public.telegram_link_codes SET used_at=now() WHERE code=p_code;
 RETURN 'linked';
 END IF;
 RETURN 'started';
END $$;
REVOKE ALL ON FUNCTION public.telegram_bot_start(bigint,text,uuid,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.telegram_bot_start(bigint,text,uuid,bigint) TO service_role;
CREATE FUNCTION public.accrue_telegram_mining_bonus() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE e bigint; last_end bigint; mined numeric:=0; base numeric:=TG_ARGV[0]::numeric; boost numeric:=TG_ARGV[1]::numeric; rate numeric:=TG_ARGV[2]::numeric;
BEGIN
 IF NEW.since<=OLD.since THEN RETURN NEW; END IF;
 FOREACH e IN ARRAY OLD.sessions LOOP mined:=mined+greatest(0,least(NEW.since,e)-OLD.since)/1000.0*base*rate; END LOOP;
 SELECT max(x) INTO last_end FROM unnest(OLD.sessions) x;
 IF last_end IS NOT NULL THEN mined:=mined+greatest(0,least(NEW.since,last_end)-OLD.since)/1000.0*OLD.boosts*boost*rate; END IF;
 IF mined>0 THEN
 UPDATE public.telegram_referrals r SET bonus_earned=bonus_earned+mined*0.10 FROM public.telegram_identities i WHERE r.invitee_id=i.telegram_id AND i.user_id=NEW.user_id;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.accrue_telegram_mining_bonus() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER telegram_mining_bonus AFTER UPDATE ON public.mining_accounts FOR EACH ROW EXECUTE FUNCTION public.accrue_telegram_mining_bonus('15','5','0.00000001');
DO $$ DECLARE def text; BEGIN
 SELECT pg_get_functiondef(oid) INTO def FROM pg_proc WHERE proname='mining_account_action' AND pronamespace='public'::regnamespace;
 def:=replace(def,'old_state := to_jsonb(a) - ''ad_id'';', 'WITH credited AS (UPDATE public.telegram_referrals r SET bonus_paid=bonus_earned FROM public.telegram_identities i WHERE r.inviter_id=i.telegram_id AND i.user_id=p_user AND r.bonus_earned>r.bonus_paid RETURNING r.bonus_earned-r.bonus_paid AS ignored) SELECT 0 INTO extra; old_state := to_jsonb(a) - ''ad_id'';');
 -- Atomically capture the unpaid difference before moving the paid marker.
 def:=replace(def,'WITH credited AS (UPDATE public.telegram_referrals r SET bonus_paid=bonus_earned FROM public.telegram_identities i WHERE r.inviter_id=i.telegram_id AND i.user_id=p_user AND r.bonus_earned>r.bonus_paid RETURNING r.bonus_earned-r.bonus_paid AS ignored) SELECT 0 INTO extra;', 'WITH due AS MATERIALIZED (SELECT r.invitee_id,r.bonus_earned-r.bonus_paid AS amount FROM public.telegram_referrals r JOIN public.telegram_identities i ON i.telegram_id=r.inviter_id WHERE i.user_id=p_user AND r.bonus_earned>r.bonus_paid FOR UPDATE OF r), credited AS (UPDATE public.telegram_referrals r SET bonus_paid=r.bonus_paid+d.amount FROM due d WHERE r.invitee_id=d.invitee_id RETURNING d.amount) SELECT coalesce(sum(amount),0) INTO extra FROM credited; a.balance:=a.balance+extra; extra:=0;');
 EXECUTE def;
END $$;