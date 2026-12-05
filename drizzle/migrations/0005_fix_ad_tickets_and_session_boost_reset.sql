DO $migration$
DECLARE def text; original text;
BEGIN
 SELECT pg_get_functiondef('public.mining_account_action(uuid,text,uuid,integer,bigint,numeric,numeric,numeric,numeric,numeric,integer,numeric,numeric,text,uuid)'::regprocedure) INTO def;
 original := def;
 def := replace(def, 'IF n=0 THEN a.boosts:=0; END IF;', 'IF n=0 THEN
  a.boosts:=0;
  IF a.ad_kind=''begin_boost'' THEN a.ad_id:=NULL; a.ad_kind:=NULL; a.ad_ready:=NULL; END IF;
 END IF;
 IF a.ad_id IS NOT NULL AND (a.ad_ready IS NULL OR t-a.ad_ready>900000) THEN a.ad_id:=NULL; a.ad_kind:=NULL; a.ad_ready:=NULL; END IF;');
 def := replace(def, 'a.sessions := a.sessions || array_fill', 'a.boosts:=0;
  IF a.ad_kind=''begin_boost'' THEN a.ad_id:=NULL; a.ad_kind:=NULL; a.ad_ready:=NULL; END IF;
  a.sessions := a.sessions || array_fill');
 def := replace(def, 'a.ad_id IS NOT NULL AND a.ad_ready>t-60000', 'a.ad_id IS NOT NULL');
 def := replace(def, 'a.ad_ready:=t+5000;', 'a.ad_ready:=t;');
 def := replace(def, 'a.ad_ready>t OR t-a.ad_ready>60000', 'a.ad_ready IS NULL OR t-a.ad_ready>900000');
 def := replace(def, 'ELSIF p_action=''finish_ad'' THEN', 'ELSIF p_action=''cancel_ad'' THEN
  IF a.ad_id=p_ticket THEN a.ad_id:=NULL; a.ad_kind:=NULL; a.ad_ready:=NULL; END IF;
 ELSIF p_action=''finish_ad'' THEN');
 IF def=original OR position('t+5000' IN def)>0 OR position('t-a.ad_ready>60000' IN def)>0 OR position('p_action=''cancel_ad''' IN def)=0 OR position('a.boosts:=0;' IN def)=0 THEN RAISE EXCEPTION 'Unexpected account function definition'; END IF;
 EXECUTE def;
END $migration$;