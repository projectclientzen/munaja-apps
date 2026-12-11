-- Owner decision 11 Dec 2026 (DECISIONS.md "ACT-NP"): activation asks only for the email and phone of the paid order.
-- The buyer lands in the app at once and makes a password later from inside the app.
--   * activate_account: the password hash may be null. A buyer account that has no password yet signs in again with
--     the same email + phone (same proof as before, same limits). An account that has a password never does: it uses
--     the password, or the reset with email + phone. Staff and admin accounts never do.
--   * password_set_first: the first password of a signed-in account. No old password exists to ask for.
--   * reset_password_self: also works for a buyer account that has no password yet (it creates one).
--   * get_access: says whether the account has a password, so the app can remind the buyer to make one.

alter table public.auth_events drop constraint if exists auth_events_kind_check;
alter table public.auth_events add constraint auth_events_kind_check
  check (kind in ('activated', 'reset_self', 'reset_admin', 'password_changed', 'signed_in_order_proof', 'password_set'));

create or replace function app_private.activate_account(p_email text, p_phone_hash text, p_password_hash text, p_ip_hash text, p_now timestamptz)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_ent_id uuid; v_uid uuid; v_matched boolean;
begin
  if p_email is null or p_phone_hash is null then return pg_catalog.jsonb_build_object('ok', false); end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('activate:' || p_email));
  -- True when email and phone belong to the same order, whatever happens next. The caller does not count such an
  -- attempt against the failure budget (T9 F2): someone who knows both is not guessing.
  v_matched := exists (select 1 from public.purchase_orders o
                       where o.customer_email_normalized = p_email and o.customer_phone_hash = p_phone_hash
                         and not o.activation_blocked);

  select pr.user_id into v_uid from public.profiles pr where pr.email_normalized = p_email;
  if v_uid is not null then
    -- The account exists. Email + phone opens it again only while it has no password, only for a buyer, and only
    -- with the phone of a paid order that the server verified with Scalev and that is linked to this account.
    if p_password_hash is null
       and not exists (select 1 from public.auth_credentials c where c.user_id = v_uid)
       and not exists (select 1 from public.user_roles r where r.user_id = v_uid)
       and exists (
         select 1 from public.access_entitlements e join public.purchase_orders o on o.id = e.purchase_order_id
         where e.user_id = v_uid and e.entitlement_type = 'lifetime'
           and o.customer_phone_hash = p_phone_hash
           and o.verified_via = 'scalev_api' and o.payment_status in ('paid', 'settled')
           and not o.activation_blocked)
    then
      insert into public.auth_events (user_id, kind, at, ip_hash) values (v_uid, 'signed_in_order_proof', p_now, p_ip_hash);
      return pg_catalog.jsonb_build_object('ok', true, 'user_id', v_uid, 'returning', true);
    end if;
    return pg_catalog.jsonb_build_object('ok', false, 'matched', v_matched);
  end if;
  if exists (select 1 from auth.users u where u.email = p_email) then
    return pg_catalog.jsonb_build_object('ok', false, 'matched', v_matched);
  end if;

  select e.id into v_ent_id
  from public.access_entitlements e
  join public.purchase_orders o on o.id = e.purchase_order_id
  where e.email_normalized = p_email
    and e.entitlement_type = 'lifetime'
    and e.status = 'active'
    and e.user_id is null
    and e.starts_at <= p_now and (e.expires_at is null or e.expires_at > p_now)
    and o.customer_phone_hash = p_phone_hash
    and o.verified_via = 'scalev_api' and o.payment_status in ('paid', 'settled')
    and not o.activation_blocked
  order by e.created_at
  limit 1
  for update of e;
  if v_ent_id is null then return pg_catalog.jsonb_build_object('ok', false, 'matched', v_matched); end if;

  v_uid := gen_random_uuid();
  insert into auth.users (id, email) values (v_uid, p_email);
  insert into public.profiles (user_id, email_normalized) values (v_uid, p_email);
  if p_password_hash is not null then
    insert into public.auth_credentials (user_id, password_hash, password_changed_at) values (v_uid, p_password_hash, p_now);
  end if;
  update public.access_entitlements e set user_id = v_uid
  where e.user_id is null and e.email_normalized = p_email and e.entitlement_type = 'lifetime'
    and e.purchase_order_id in (
      select o.id from public.purchase_orders o where o.customer_phone_hash = p_phone_hash and not o.activation_blocked);
  insert into public.auth_events (user_id, kind, at, ip_hash) values (v_uid, 'activated', p_now, p_ip_hash);
  return pg_catalog.jsonb_build_object('ok', true, 'user_id', v_uid, 'returning', false);
end $$;

-- First password of a signed-in account. Refuses when a password already exists (that path needs the old one).
create or replace function app_private.password_set_first(p_uid uuid, p_new_hash text, p_ip_hash text, p_now timestamptz)
returns boolean
language plpgsql set search_path = '' as $$
begin
  insert into public.auth_credentials (user_id, password_hash, password_changed_at)
  values (p_uid, p_new_hash, p_now)
  on conflict (user_id) do nothing;
  if not found then return false; end if;
  insert into public.auth_events (user_id, kind, at, ip_hash) values (p_uid, 'password_set', p_now, p_ip_hash);
  return true;
end $$;

create or replace function app_private.reset_password_self(p_email text, p_phone_hash text, p_new_hash text, p_ip_hash text, p_now timestamptz)
returns jsonb
language plpgsql set search_path = '' as $$
declare v_uid uuid; v_matched boolean;
begin
  if p_email is null or p_phone_hash is null or p_new_hash is null then return pg_catalog.jsonb_build_object('ok', false); end if;
  v_matched := exists (select 1 from public.purchase_orders o
                       where o.customer_email_normalized = p_email and o.customer_phone_hash = p_phone_hash
                         and not o.activation_blocked);
  select p.user_id into v_uid from public.profiles p where p.email_normalized = p_email for update of p;
  if v_uid is null then return pg_catalog.jsonb_build_object('ok', false, 'matched', v_matched); end if;
  -- Admin and staff accounts get a reset link from an admin (audited), never the buyer path.
  if exists (select 1 from public.user_roles r where r.user_id = v_uid) then
    return pg_catalog.jsonb_build_object('ok', false);
  end if;
  if not exists (
    select 1 from public.access_entitlements e join public.purchase_orders o on o.id = e.purchase_order_id
    where e.user_id = v_uid and o.customer_phone_hash = p_phone_hash and not o.activation_blocked
  ) then
    return pg_catalog.jsonb_build_object('ok', false, 'matched', v_matched);
  end if;
  insert into public.auth_credentials (user_id, password_hash, password_changed_at) values (v_uid, p_new_hash, p_now)
  on conflict (user_id) do update set password_hash = excluded.password_hash, password_changed_at = excluded.password_changed_at;
  update public.user_devices set revoked_at = p_now where user_id = v_uid and revoked_at is null;
  delete from public.pending_logins where user_id = v_uid and used_at is null;
  update public.auth_tokens set revoked_at = p_now where user_id = v_uid and used_at is null and revoked_at is null;
  insert into public.auth_events (user_id, kind, at, ip_hash) values (v_uid, 'reset_self', p_now, p_ip_hash);
  return pg_catalog.jsonb_build_object('ok', true, 'user_id', v_uid);
end $$;

create or replace function app_private.get_access(p_uid uuid, p_now timestamptz) returns jsonb
language plpgsql stable set search_path = '' as $$
declare v_status text; v_done boolean; v_exp timestamptz; v_active boolean;
begin
  v_active := app_private.has_active_entitlement(p_uid, p_now);
  select e.expires_at into v_exp from public.access_entitlements e
    where e.user_id = p_uid and e.status = 'active' order by e.starts_at desc limit 1;
  v_status := case
    when v_active then 'active'
    when exists (select 1 from public.access_entitlements e where e.user_id = p_uid and e.status = 'pending_verification')
      then 'awaiting_order_verification'
    when exists (select 1 from public.access_entitlements e where e.user_id = p_uid and e.status in ('suspended', 'revoked'))
      then 'suspended'
    else 'none' end;
  select coalesce(p.onboarding_completed, false) into v_done from public.profiles p where p.user_id = p_uid;
  return pg_catalog.jsonb_build_object(
    'authenticated', true,
    'access_status', v_status,
    'entitlement_type', case when v_active then 'lifetime' end,
    'expires_at', case when v_active and v_exp is not null then app_private.iso(v_exp) end,
    'onboarding_completed', v_active and coalesce(v_done, false),
    'has_password', exists (select 1 from public.auth_credentials c where c.user_id = p_uid));
end $$;

revoke all on function app_private.password_set_first(uuid, text, text, timestamptz) from public, anon, authenticated;
grant execute on function app_private.password_set_first(uuid, text, text, timestamptz) to service_role;
