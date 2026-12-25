-- Delixious onboarding + autonomous operations. Apply staging first, then production.
create table if not exists public.onboarding_profiles(
 user_id uuid primary key references public.profiles(id) on delete cascade,
 role text not null check(role in('customer','restaurant','rider')),
 status text not null default 'pending' check(status in('pending','approved','rejected','completed')),
 city text,legal_name text not null,verify_address text not null,date_of_birth date,cac_number text,
 data jsonb not null default '{}'::jsonb,submitted_at timestamptz not null default now(),
 reviewed_at timestamptz,reviewed_by uuid references public.profiles(id) on delete set null,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now());
create index if not exists idx_onboarding_status_role_submitted on public.onboarding_profiles(status,role,submitted_at desc);
create index if not exists idx_onboarding_city on public.onboarding_profiles(city) where city is not null;
alter table public.onboarding_profiles enable row level security;
drop policy if exists onboarding_own on public.onboarding_profiles;
create policy onboarding_own on public.onboarding_profiles for all using(auth.uid()=user_id) with check(auth.uid()=user_id);
drop trigger if exists trg_onboarding_updated_at on public.onboarding_profiles;
create trigger trg_onboarding_updated_at before update on public.onboarding_profiles for each row execute function public.set_updated_at();
-- Scalability / autonomous-job indexes (partial, bounded)
create index if not exists idx_orders_pending_payment_created on public.orders(created_at) where status='pending' and payment_status='pending';
create index if not exists idx_notifications_unread_user_created on public.notifications(user_id,created_at desc) where is_read=false;
create index if not exists idx_notifications_read_created on public.notifications(created_at) where is_read=true;
create index if not exists idx_restaurants_approved_open_rating on public.restaurants(rating_avg desc,id) where approval_status='approved' and is_open=true;
create index if not exists idx_menu_available_restaurant_created on public.menu_items(restaurant_id,created_at desc) where is_available=true;
-- DB-native cleanup if pg_cron exists (app job also runs; both idempotent/bounded by predicates)
do $$ begin
 if exists(select 1 from pg_extension where extname='pg_cron') then
  perform cron.unschedule(jobid) from cron.job where jobname='delixious-maintenance';
  perform cron.schedule('delixious-maintenance','*/15 * * * *',$job$
    update public.orders set status='cancelled',payment_status='failed'
     where status='pending' and payment_status='pending' and created_at<now()-interval '45 minutes';
    delete from public.notifications where is_read=true and created_at<now()-interval '90 days';
  $job$);
 end if;
exception when others then raise notice 'pg_cron maintenance not scheduled: %',sqlerrm; end $$;
