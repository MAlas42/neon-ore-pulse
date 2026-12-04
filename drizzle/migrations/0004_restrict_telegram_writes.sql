REVOKE ALL ON public.telegram_link_codes FROM anon, authenticated;
REVOKE ALL ON public.telegram_identities, public.telegram_referrals FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.telegram_identities, public.telegram_referrals FROM authenticated;
GRANT SELECT ON public.telegram_identities, public.telegram_referrals TO authenticated;
GRANT ALL ON public.telegram_identities, public.telegram_referrals, public.telegram_link_codes TO service_role;