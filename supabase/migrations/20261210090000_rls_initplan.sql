-- Performance des règles d'accès (conseiller Supabase « auth_rls_initplan »).
--
-- auth.uid() ne change pas pendant une requête, mais écrit tel quel dans une politique il est
-- réévalué pour chaque ligne. Entre parenthèses avec « select », PostgreSQL le calcule une seule
-- fois par requête (InitPlan). Les règles restent exactement les mêmes : seules les expressions
-- USING / WITH CHECK sont réécrites, rôles et commandes concernés ne changent pas.

alter policy profil_lecture on public.profiles
  using (public.can_read() and (user_id = (select auth.uid()) or public.is_admin()));

alter policy commande_autorisee on public.commands
  with check (
    public.mfa_verified()
    and created_by = (select auth.uid())
    and status = 'pending'
    and (
      public.app_role() = 'admin'
      or (
        public.app_role() = 'user'
        and (
          command = 'emergency_stop'
          or (
            command in ('pause_portfolio', 'resume_portfolio')
            and portfolio_id = public.own_portfolio()
          )
        )
      )
    )
  );

alter policy lecture_de_mes_abonnements on public.push_subscriptions
  using (public.can_read() and user_id = (select auth.uid()));

alter policy abonnement_autorise on public.push_subscriptions
  with check (public.mfa_verified() and public.can_read() and user_id = (select auth.uid()));

alter policy suppression_de_mes_abonnements on public.push_subscriptions
  using (public.mfa_verified() and user_id = (select auth.uid()));
